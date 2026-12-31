import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { EMAIL, PASSWORD, boot } from './helpers';
import type { Harness } from './helpers';

let h: Harness;
beforeAll(async () => { h = await boot(); });
afterAll(async () => { await h.close(); });

describe('auth (BR-01, FR-A1..A4)', () => {
  it('rejects unauthenticated access', async () => {
    await h.agent().get('/api/v1/auth/me').expect(401);
    await h.agent().get('/api/v1/ledgers').expect(401);
  });

  it('logs in with an httpOnly cookie and reports the session', async () => {
    const a = h.agent();
    const r = await a.post('/api/v1/auth/login').send({ email: EMAIL, password: PASSWORD }).expect(200);
    const cookie = String(r.headers['set-cookie']);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Strict/i);
    const me = await a.get('/api/v1/auth/me').expect(200);
    expect(me.body.email).toBe(EMAIL);
    expect(me.body.selectedCompany).toBeNull();
  });

  it('requires a company before company data is reachable', async () => {
    const a = await h.login();
    const r = await a.get('/api/v1/ledgers').expect(409);
    expect(r.body.error.code).toBe('NO_COMPANY');
  });

  it('validates the login body with Zod', async () => {
    const r = await h.agent().post('/api/v1/auth/login').send({ email: 'nope' }).expect(422);
    expect(r.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('logs out and invalidates the session', async () => {
    const a = await h.login('ANGALAMMAN');
    await a.post('/api/v1/auth/logout').expect(200);
    await a.get('/api/v1/auth/me').expect(401);
  });

  it('locks the account after repeated wrong passwords, then refuses even the right one', async () => {
    const a = h.agent();
    for (let i = 0; i < 5; i++) {
      await a.post('/api/v1/auth/login').send({ email: EMAIL, password: 'wrong-password' }).expect(401);
    }
    const r = await a.post('/api/v1/auth/login').send({ email: EMAIL, password: PASSWORD }).expect(423);
    expect(r.body.error.code).toBe('ACCOUNT_LOCKED');
    // unlock for the remaining tests
    await h.registry.system().authAccount.updateMany({ data: { lockedUntil: null, failedAttempts: 0 } });
  });

  it('expires idle sessions (session timeout)', async () => {
    const a = await h.login('ANGALAMMAN');
    await h.registry.system().session.updateMany({ data: { lastSeenAt: new Date(Date.now() - 3 * 3600_000) } });
    await a.get('/api/v1/auth/me').expect(401);
  });

  it('changes the password', async () => {
    const a = await h.login();
    await a.post('/api/v1/auth/change-password').send({ currentPassword: 'bad', newPassword: 'another-long-password' }).expect(400);
    await a.post('/api/v1/auth/change-password').send({ currentPassword: PASSWORD, newPassword: 'another-long-password' }).expect(200);
    await h.agent().post('/api/v1/auth/login').send({ email: EMAIL, password: PASSWORD }).expect(401);
    const b = h.agent();
    await b.post('/api/v1/auth/login').send({ email: EMAIL, password: 'another-long-password' }).expect(200);
    await b.post('/api/v1/auth/change-password').send({ currentPassword: 'another-long-password', newPassword: PASSWORD }).expect(200);
  });
});

describe('company selection and switching (BR-02, FR-A2/A3)', () => {
  it('lists both companies with name and financial year', async () => {
    const a = await h.login();
    const r = await a.get('/api/v1/companies').expect(200);
    expect(r.body.companies).toHaveLength(2);
    expect(r.body.companies.map((c: { code: string }) => c.code).sort()).toEqual(['ANGALAMMAN', 'BHAGAVATHI']);
    expect(r.body.companies[0].financialYear).toMatch(/^\d{4}-\d{2}$/);
    expect(r.body.companies.find((c: { code: string }) => c.code === 'ANGALAMMAN').chipColor).toBe('#3B5BDB');
  });

  it('switches company without re-login and remembers the last company', async () => {
    const a = await h.login('ANGALAMMAN');
    expect((await a.get('/api/v1/company').expect(200)).body.code).toBe('ANGALAMMAN');
    await a.post('/api/v1/companies/BHAGAVATHI/select').expect(200);
    expect((await a.get('/api/v1/company').expect(200)).body.code).toBe('BHAGAVATHI');
    const list = await a.get('/api/v1/companies').expect(200);
    expect(list.body.lastCompany).toBe('BHAGAVATHI');
  });

  it('rejects an unknown company code', async () => {
    const a = await h.login();
    await a.post('/api/v1/companies/EVIL/select').expect(422);
  });

  it('never mixes company data: ledgers/items created in A are invisible in B', async () => {
    const a = await h.login('ANGALAMMAN');
    const created = await a.post('/api/v1/ledgers').send({
      name: 'isolation check', category: 'BUYER', addressLine1: 'x', stateCode: '33', country: 'India', mobile: '9000000001',
    }).expect(201);
    const id = created.body.ledger.id as string;
    await a.get(`/api/v1/ledgers/${id}`).expect(200);

    await a.post('/api/v1/companies/BHAGAVATHI/select').expect(200);
    await a.get(`/api/v1/ledgers/${id}`).expect(404);
    const list = await a.get('/api/v1/ledgers?q=ISOLATION').expect(200);
    expect(list.body.total).toBe(0);
    // company id/code in the request cannot override the session company
    await a.get(`/api/v1/ledgers?company=ANGALAMMAN&q=ISOLATION`).expect(200).then((r) => expect(r.body.total).toBe(0));
    const snap = await a.get('/api/v1/ledgers/snapshot').expect(200);
    expect(snap.body.items.some((l: { id: string }) => l.id === id)).toBe(false);
    // direct DB check: the row physically lives only in the Angalamman database
    expect(await h.registry.company('BHAGAVATHI').ledger.count({ where: { name: 'ISOLATION CHECK' } })).toBe(0);
    expect(await h.registry.company('ANGALAMMAN').ledger.count({ where: { name: 'ISOLATION CHECK' } })).toBe(1);
  });
});

describe('network and request guards', () => {
  it('blocks non-LAN clients (shop-LAN-only)', async () => {
    const { ipAllowList } = await import('../src/middleware');
    const mw = ipAllowList('10.0.0.0/8');
    let err: unknown;
    mw({ socket: { remoteAddress: '8.8.8.8' }, path: '/x' } as never, {} as never, (e?: unknown) => { err = e; });
    expect(err).toBeTruthy();
    let ok = true;
    mw({ socket: { remoteAddress: '::ffff:10.1.2.3' }, path: '/x' } as never, {} as never, (e?: unknown) => { ok = !e; });
    expect(ok).toBe(true);
  });

  it('rejects cross-origin state-changing requests', async () => {
    const a = await h.login('ANGALAMMAN');
    await a.post('/api/v1/companies/BHAGAVATHI/select').set('Origin', 'https://evil.example').expect(403);
    await a.post('/api/v1/companies/BHAGAVATHI/select').set('Referer', 'https://evil.example/attack').expect(403);
  });

  it('blocks backup path traversal outside BACKUP_DIR', async () => {
    const a = await h.login('ANGALAMMAN');
    await a.post('/api/v1/backup/run?dir=../outside').expect(400);
    await a.post('/api/v1/backup/run?dir=C:\\Windows').expect(400);
  });

  it('fails closed on unconfigured or unsigned WhatsApp webhooks', async () => {
    const prevVerify = process.env.WHATSAPP_VERIFY_TOKEN;
    const prevSecret = process.env.WHATSAPP_APP_SECRET;
    try {
      delete process.env.WHATSAPP_VERIFY_TOKEN;
      delete process.env.WHATSAPP_APP_SECRET;
      await h.agent().get('/api/v1/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=ubi-verify-token&hub.challenge=123').expect(503);
      await h.agent().post('/api/v1/whatsapp/webhook').send({ entry: [] }).expect(403);

      process.env.WHATSAPP_APP_SECRET = 'test-secret-key';
      await h.agent().post('/api/v1/whatsapp/webhook').set('x-hub-signature-256', 'sha256=deadbeef').send({ entry: [] }).expect(403);
    } finally {
      if (prevVerify === undefined) delete process.env.WHATSAPP_VERIFY_TOKEN;
      else process.env.WHATSAPP_VERIFY_TOKEN = prevVerify;
      if (prevSecret === undefined) delete process.env.WHATSAPP_APP_SECRET;
      else process.env.WHATSAPP_APP_SECRET = prevSecret;
    }
  });

  it('serves OpenAPI docs generated from the Zod schemas', async () => {
    const r = await h.agent().get('/api/openapi.json').expect(200);
    expect(r.body.openapi).toMatch(/^3\./);
    expect(Object.keys(r.body.paths)).toEqual(expect.arrayContaining(['/api/v1/ledgers', '/api/v1/items', '/api/v1/auth/login', '/api/v1/ledgers/{id}']));
    await h.agent().get('/api/docs/').expect(200);
  });

  it('reports health', async () => {
    const r = await h.agent().get('/api/v1/health').expect(200);
    expect(r.body.ok).toBe(true);
  });
});
