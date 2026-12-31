import ExcelJS from 'exceljs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { boot, itemBody, ledgerBody } from './helpers';
import type { Harness } from './helpers';
import type { Agent } from 'supertest';

let h: Harness;
let a: Agent;
beforeAll(async () => { h = await boot(); a = await h.login('ANGALAMMAN'); });
afterAll(async () => { await h.close(); });

describe('ledgers (FR-C1..C4, BR-04..06)', () => {
  it('upper-cases names and sets the Primary region for Tamil Nadu', async () => {
    const r = await a.post('/api/v1/ledgers').set('X-Staff-Name', encodeURIComponent('Ravi')).send(ledgerBody({ name: ' sri vinayaka motors ' })).expect(201);
    expect(r.body.ledger.name).toBe('SRI VINAYAKA MOTORS');
    expect(r.body.ledger.region).toBe('PRIMARY');
  });

  it('flags Secondary for another state and Third for foreign parties', async () => {
    const s = await a.post('/api/v1/ledgers').send(ledgerBody({ name: 'karnataka co', stateCode: '29' })).expect(201);
    expect(s.body.ledger.region).toBe('SECONDARY');
    const t = await a.post('/api/v1/ledgers').send(ledgerBody({ name: 'dubai co', country: 'UAE', stateCode: undefined, mobile: '+971500000' })).expect(201);
    expect(t.body.ledger.region).toBe('THIRD');
    expect(t.body.ledger.stateCode).toBeUndefined();
  });

  it('ignores a client-supplied region (cannot conflict)', async () => {
    const r = await a.post('/api/v1/ledgers').send(ledgerBody({ name: 'region try', stateCode: '29', region: 'PRIMARY' })).expect(201);
    expect(r.body.ledger.region).toBe('SECONDARY');
  });

  it('requires a valid Indian state for Indian parties', async () => {
    await a.post('/api/v1/ledgers').send(ledgerBody({ name: 'no state', stateCode: undefined })).expect(400);
    await a.post('/api/v1/ledgers').send(ledgerBody({ name: 'bad state', stateCode: '99' })).expect(400);
  });

  it('rejects duplicate names and warns on duplicate GSTIN', async () => {
    await a.post('/api/v1/ledgers').send(ledgerBody({ name: 'dup name' })).expect(201);
    await a.post('/api/v1/ledgers').send(ledgerBody({ name: 'DUP NAME' })).expect(409);
    await a.post('/api/v1/ledgers').send(ledgerBody({ name: 'gst one', gstin: '33ABCDE1234F1Z5' })).expect(201);
    const r = await a.post('/api/v1/ledgers').send(ledgerBody({ name: 'gst two', gstin: '33abcde1234f1z5' })).expect(201);
    expect(r.body.warnings[0]).toMatch(/DUPLICATE_GSTIN.*GST ONE/);
  });

  it('validates GSTIN, PIN and WhatsApp format', async () => {
    await a.post('/api/v1/ledgers').send(ledgerBody({ name: 'v1', gstin: 'BADGSTIN' })).expect(422);
    await a.post('/api/v1/ledgers').send(ledgerBody({ name: 'v2', pin: '123' })).expect(422);
    await a.post('/api/v1/ledgers').send(ledgerBody({ name: 'v3', whatsappNumber: '98765' })).expect(422);
    await a.post('/api/v1/ledgers').send(ledgerBody({ name: 'v4', gstin: 'URD', whatsappNumber: '+919876543210' })).expect(201);
  });

  it('stores opening balance per financial year and updates the name casing on edit', async () => {
    const c = await a.post('/api/v1/ledgers').send(ledgerBody({ name: 'opening co', openingBalance: { amount: '1500.50', type: 'CR' } })).expect(201);
    expect(c.body.ledger.openingBalance).toEqual({ amount: '1500.50', type: 'CR' });
    const u = await a.put(`/api/v1/ledgers/${c.body.ledger.id}`).send(ledgerBody({ name: 'opening co ltd', openingBalance: { amount: '10', type: 'DR' } })).expect(200);
    expect(u.body.ledger.name).toBe('OPENING CO LTD');
    expect(u.body.ledger.openingBalance.amount).toBe('10.00');
  });

  it('searches by any part of the name', async () => {
    const r = await a.get('/api/v1/ledgers?q=vinayaka').expect(200);
    expect(r.body.items.map((l: { name: string }) => l.name)).toContain('SRI VINAYAKA MOTORS');
  });

  it('deactivates and never deletes used ledgers', async () => {
    const c = await a.post('/api/v1/ledgers').send(ledgerBody({ name: 'used co' })).expect(201);
    const id = c.body.ledger.id as string;
    await h.registry.company('ANGALAMMAN').ledger.update({ where: { id }, data: { hasTransactions: true } });
    await a.delete(`/api/v1/ledgers/${id}`).expect(409);
    await a.post(`/api/v1/ledgers/${id}/deactivate`).expect(200);
    const list = await a.get('/api/v1/ledgers?q=USED CO').expect(200);
    expect(list.body.total).toBe(0); // hidden by default
    expect((await a.get('/api/v1/ledgers?q=USED CO&active=all').expect(200)).body.total).toBe(1);
    await a.post(`/api/v1/ledgers/${id}/activate`).expect(200);
    const unused = await a.post('/api/v1/ledgers').send(ledgerBody({ name: 'unused co' })).expect(201);
    await a.delete(`/api/v1/ledgers/${unused.body.ledger.id}`).expect(200);
  });

  it('writes an audit log with the staff name (BR-13)', async () => {
    const c = await a.post('/api/v1/ledgers').set('X-Staff-Name', encodeURIComponent('Lakshmi')).send(ledgerBody({ name: 'audited co' })).expect(201);
    const log = await a.get(`/api/v1/audit-log?entity=Ledger&entityId=${c.body.ledger.id}`).expect(200);
    expect(log.body.items[0].action).toBe('CREATE');
    expect(log.body.items[0].staffName).toBe('Lakshmi');
    expect(log.body.items[0].after.name).toBe('AUDITED CO');
  });

  it('round-trips through Excel export and import, upper-casing imported names', async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('L');
    ws.addRow(['Name', 'Category', 'Address 1', 'City', 'State Code', 'Mobile', 'GSTIN', 'Opening Balance', 'Opening Type']);
    ws.addRow(['import one', 'Buyer', '5 Lane', 'Salem', '33', '9000011111', '', '250', 'Dr']);
    ws.addRow(['import bad', 'Buyer', '5 Lane', 'Salem', '33', '9000011111', 'XX', '0', 'Dr']);
    ws.addRow(['IMPORT ONE', 'Buyer', '5 Lane', 'Salem', '33', '9000011111', '', '0', 'Dr']);
    const buf = Buffer.from(await wb.xlsx.writeBuffer());
    const dry = await a.post('/api/v1/ledgers/import?dryRun=true').attach('file', buf, 'l.xlsx').expect(200);
    expect(dry.body).toMatchObject({ dryRun: true, created: 1, errors: [{ row: 3 }] });
    expect((await a.get('/api/v1/ledgers?q=IMPORT ONE')).body.total).toBe(0); // dry run wrote nothing
    const real = await a.post('/api/v1/ledgers/import').attach('file', buf, 'l.xlsx').expect(200);
    expect(real.body.created).toBe(1);
    expect(real.body.skipped).toBe(1);
    const found = await a.get('/api/v1/ledgers?q=IMPORT ONE').expect(200);
    expect(found.body.items[0].name).toBe('IMPORT ONE');
    expect(found.body.items[0].openingBalance.amount).toBe('250.00');

    const exp = await a.get('/api/v1/ledgers/export').buffer(true).parse((res, cb) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('end', () => cb(null, Buffer.concat(chunks)));
    }).expect(200);
    const out = new ExcelJS.Workbook();
    await out.xlsx.load(exp.body as unknown as ExcelJS.Buffer);
    expect(out.worksheets[0]!.rowCount).toBeGreaterThan(5);
  });

  it('provides an incremental cache feed', async () => {
    const full = await a.get('/api/v1/ledgers/snapshot').expect(200);
    expect(full.body.full).toBe(true);
    await new Promise((r) => setTimeout(r, 20));
    await a.post('/api/v1/ledgers').send(ledgerBody({ name: 'after snapshot' })).expect(201);
    const inc = await a.get(`/api/v1/ledgers/snapshot?since=${encodeURIComponent(full.body.serverTime)}`).expect(200);
    expect(inc.body.items.map((l: { name: string }) => l.name)).toEqual(['AFTER SNAPSHOT']);
  });
});

describe('items (FR-D1..D6)', () => {
  let unitId: string;
  beforeAll(async () => {
    unitId = (await a.get('/api/v1/units')).body.items.find((u: { code: string }) => u.code === 'NOS').id;
  });

  it('creates an item with opening stock as a stock movement', async () => {
    const r = await a.post('/api/v1/items').send(itemBody(unitId, { openingStock: '25' })).expect(201);
    expect(r.body.code).toBe('IT-1');
    expect(r.body.openingStock).toBe('25.000');
    const mv = await h.registry.company('ANGALAMMAN').stockMovement.findMany({ where: { itemId: r.body.id } });
    expect(mv).toHaveLength(1);
    expect(mv[0]!.sourceType).toBe('OPENING');
    expect(mv[0]!.qty.toFixed(3)).toBe('25.000');
    const u = await a.put(`/api/v1/items/${r.body.id}`).send(itemBody(unitId, { openingStock: '40' })).expect(200);
    expect(u.body.openingStock).toBe('40.000');
    expect(await h.registry.company('ANGALAMMAN').stockMovement.count({ where: { itemId: r.body.id } })).toBe(1);
  });

  it('rejects duplicate codes, unknown GST rates and bad HSN', async () => {
    await a.post('/api/v1/items').send(itemBody(unitId)).expect(409);
    await a.post('/api/v1/items').send(itemBody(unitId, { code: 'it-2', gstPercent: '7.00' })).expect(400);
    await a.post('/api/v1/items').send(itemBody(unitId, { code: 'it-3', hsn: 'AB' })).expect(422);
  });

  it('keeps money as exact decimal strings', async () => {
    const r = await a.post('/api/v1/items').send(itemBody(unitId, { code: 'dec-1', saleRate: '0.10', purchaseRate: '33.33' })).expect(201);
    expect(r.body.saleRate).toBe('0.10');
    expect(r.body.purchaseRate).toBe('33.33');
    await a.post('/api/v1/items').send(itemBody(unitId, { code: 'dec-2', saleRate: '1.005' })).expect(422);
  });

  it('filters and searches by code or part of name', async () => {
    await a.post('/api/v1/items').send(itemBody(unitId, { code: 'find-me', name: 'Chrome Searchable Hero', gstPercent: '5.00' })).expect(201);
    expect((await a.get('/api/v1/items?q=searchable')).body.total).toBe(1);
    expect((await a.get('/api/v1/items?q=FIND-')).body.total).toBe(1);
    expect((await a.get('/api/v1/items?gstPercent=5.00')).body.items.map((i: { code: string }) => i.code)).toEqual(['FIND-ME']);
  });

  it('deactivates items; used items cannot be deleted', async () => {
    const r = await a.post('/api/v1/items').send(itemBody(unitId, { code: 'used-1' })).expect(201);
    await h.registry.company('ANGALAMMAN').stockMovement.create({
      data: { itemId: r.body.id, date: new Date(), financialYearId: (await h.registry.company('ANGALAMMAN').financialYear.findFirstOrThrow({ where: { isCurrent: true } })).id, qty: '-1', sourceType: 'SALE' },
    });
    await a.delete(`/api/v1/items/${r.body.id}`).expect(409);
    await a.post(`/api/v1/items/${r.body.id}/deactivate`).expect(200);
    expect((await a.get('/api/v1/items?q=USED-1')).body.total).toBe(0);
    const free = await a.post('/api/v1/items').send(itemBody(unitId, { code: 'free-1', openingStock: '5' })).expect(201);
    await a.delete(`/api/v1/items/${free.body.id}`).expect(200);
  });

  it('imports items from Excel, creating units and groups, reporting row errors', async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('I');
    ws.addRow(['Code', 'Name', 'Type', 'Unit', 'Group', 'HSN', 'GST %', 'Sale Rate', 'Opening Stock']);
    ws.addRow(['imp-1', 'Imported Guard', 'Finished Goods', 'nos', 'Hero', '87141090', '18', '99.5', '10']);
    ws.addRow(['imp-2', 'Bad GST', 'Trading', 'NOS', 'Hero', '8714', '9', '10', '0']);
    const buf = Buffer.from(await wb.xlsx.writeBuffer());
    const r = await a.post('/api/v1/items/import').attach('file', buf, 'i.xlsx').expect(200);
    expect(r.body.created).toBe(1);
    expect(r.body.errors).toHaveLength(1);
    expect(r.body.errors[0].row).toBe(3);
    const item = (await a.get('/api/v1/items?q=IMP-1')).body.items[0];
    expect(item.saleRate).toBe('99.50');
    expect(item.group).toBe('HERO');
  });

  it('serves a ~2,500 item cache feed quickly', async () => {
    const db = h.registry.company('ANGALAMMAN');
    const have = await db.item.count();
    await db.item.createMany({
      data: Array.from({ length: 2500 - have }, (_, i) => ({
        code: `BULK-${i}`, name: `BULK ITEM ${i}`, itemType: 'FINISHED' as const, unitId, hsn: '8714', gstPercent: '18.00',
      })),
    });
    const t0 = Date.now();
    const r = await a.get('/api/v1/items/snapshot').expect(200);
    expect(r.body.items.length).toBeGreaterThanOrEqual(2500);
    expect(Date.now() - t0).toBeLessThan(3000);
  });
});

describe('masters and settings (BR-11, Q-02/Q-07/Q-09)', () => {
  it('lists seeded tax rates and region rules (config tables)', async () => {
    const rates = (await a.get('/api/v1/tax-rates').expect(200)).body.items.map((t: { percent: string }) => t.percent);
    expect(rates).toEqual(expect.arrayContaining(['0.00', '5.00', '18.00']));
    const rules = (await a.get('/api/v1/tax-config/region-rules').expect(200)).body;
    expect(Object.fromEntries(rules.rules.map((x: { region: string; taxMode: string }) => [x.region, x.taxMode]))).toEqual({
      PRIMARY: 'CGST_SGST', SECONDARY: 'IGST', THIRD: 'EXEMPT',
    });
    expect(rules.status).toBe('PENDING_CA_CONFIRMATION');
  });

  it('lets the CA mapping be changed without code', async () => {
    const put = await a.put('/api/v1/tax-config/region-rules').send({ rules: [
      { region: 'PRIMARY', taxMode: 'CGST_SGST' }, { region: 'SECONDARY', taxMode: 'IGST' }, { region: 'THIRD', taxMode: 'IGST', notes: 'LUT not used' },
    ] }).expect(200);
    expect(put.body.rules).toHaveLength(3);
    await a.put('/api/v1/tax-config/region-rules').send({ rules: [
      { region: 'PRIMARY', taxMode: 'CGST_SGST' }, { region: 'SECONDARY', taxMode: 'IGST' }, { region: 'THIRD', taxMode: 'EXEMPT' },
    ] }).expect(200);
  });

  it('exposes configurable copy types, estimate visibility and reminder schedule', async () => {
    const s = (await a.get('/api/v1/settings').expect(200)).body;
    expect(s.copyTypes.length).toBeGreaterThanOrEqual(3);
    await a.put('/api/v1/settings/estimateEnabled').send({ value: false }).expect(200);
    expect((await a.get('/api/v1/settings')).body.estimateEnabled).toBe(false);
    // per-company: Bhagavathi is unaffected
    const b = await h.login('BHAGAVATHI');
    expect((await b.get('/api/v1/settings')).body.estimateEnabled).toBe(true);
    await a.put('/api/v1/settings/estimateEnabled').send({ value: true }).expect(200);
    await a.put('/api/v1/settings/reminderSchedule').send({ value: { firstAfterDays: -1 } }).expect(400);
    await a.put('/api/v1/settings/bogus').send({ value: 1 }).expect(422);
  });

  it('seeds number series with the configured formats', async () => {
    const items = (await a.get('/api/v1/number-series').expect(200)).body.items as { docType: string; prefix: string; format: string }[];
    expect(items.find((x) => x.docType === 'SALE_GST')!.format).toBe('{number}/{fy}');
    expect(items.find((x) => x.docType === 'ESTIMATE')).toMatchObject({ prefix: 'H-', format: '{prefix}{number}' });
  });

  it('only lets the next number move forward', async () => {
    const s = ((await a.get('/api/v1/number-series')).body.items as { id: string; docType: string; nextNumber: number }[]).find((x) => x.docType === 'SALE_GST')!;
    const forwardTarget = Math.max(386, s.nextNumber + 10);
    await a.put(`/api/v1/number-series/${s.id}`).send({ prefix: '', format: '{number}/{fy}', padding: 0, nextNumber: forwardTarget }).expect(200);
    await a.put(`/api/v1/number-series/${s.id}`).send({ prefix: '', format: '{number}/{fy}', padding: 0, nextNumber: 10 }).expect(409);
    await a.put(`/api/v1/number-series/${s.id}`).send({ prefix: '', format: 'no-number-token', padding: 0 }).expect(422);
  });

  it('manages simple masters and blocks deleting used ones', async () => {
    const g = await a.post('/api/v1/item-groups').send({ name: 'new group' }).expect(201);
    expect(g.body.name).toBe('NEW GROUP');
    await a.post('/api/v1/item-groups').send({ name: 'NEW GROUP' }).expect(409);
    await a.delete(`/api/v1/item-groups/${g.body.id}`).expect(200);
    const hero = (await a.get('/api/v1/item-groups')).body.items.find((x: { name: string }) => x.name === 'HERO');
    const unit = (await a.get('/api/v1/units')).body.items[0];
    await a.post('/api/v1/items').send(itemBody(unit.id, { code: 'grp-1', groupId: hero.id })).expect(201);
    await a.delete(`/api/v1/item-groups/${hero.id}`).expect(409);
  });

  it('updates company details (FR-L1) with audit', async () => {
    const cur = (await a.get('/api/v1/company')).body;
    const r = await a.put('/api/v1/company').send({
      name: cur.name, addressLines: ['1 Salem Road', 'Salem 636001'], phones: ['0427-1234567'], stateCode: '33',
      gstin: '33ABCDE1234F1Z5', bankName: 'Test Bank', bankAccount: '123456', bankIfsc: 'TEST0001', terms: 'Subject to Salem jurisdiction',
    }).expect(200);
    expect(r.body.gstin).toBe('33ABCDE1234F1Z5');
    expect((await a.get('/api/v1/audit-log?entity=Company')).body.total).toBeGreaterThan(0);
  });
});
