import { networkInterfaces } from 'node:os';
import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { changePasswordSchema, loginSchema, companyCodeSchema, COMPANY_CODES } from '@ubi/shared';
import type { CompanyCode, CompanySummary } from '@ubi/shared';
import { mount } from '../api';
import { conflict, notFound } from '../http';
import { SESSION_COOKIE } from '../middleware';
import { COMPANY_DEFAULTS } from '../config';
import type { Env } from '../config';
import type { DbRegistry } from '../db';
import type { AuthService } from '../services/auth';
import type { SessionService } from '../services/session';
import { writeAudit } from '../services/audit';

interface Deps {
  env: Env;
  registry: DbRegistry;
  auth: AuthService;
  sessions: SessionService;
}

/** Routes usable without a selected company (auth + company selection). */
export function authRoutes({ env, registry, auth, sessions }: Deps): Router {
  const r = Router();
  const cookieOpts = {
    httpOnly: true,
    sameSite: 'strict' as const,
    secure: env.COOKIE_SECURE,
    path: '/',
    maxAge: env.SESSION_ABSOLUTE_HOURS * 3600_000,
  };
  const loginLimiter = rateLimit({
    windowMs: 15 * 60_000,
    limit: env.NODE_ENV === 'test' ? 1000 : 30,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: { code: 'RATE_LIMITED', message: 'Too many attempts. Try again later.' } },
  });

  mount(r, '/auth', {
    method: 'post', path: '/login', tag: 'Auth', summary: 'Sign in with the single account', public: true,
    body: loginSchema, pre: [loginLimiter],
    handler: async (req, res) => {
      const { email, password } = req.body as z.infer<typeof loginSchema>;
      const { accountId, lastCompany } = await auth.login(email, password);
      void sessions.purgeExpired().catch(() => undefined);
      const token = await sessions.create(accountId);
      res.cookie(SESSION_COOKIE, token, cookieOpts);
      res.json({ email, lastCompany: lastCompany && (COMPANY_CODES as readonly string[]).includes(lastCompany) ? lastCompany : null });
    },
  });

  mount(r, '/auth', {
    method: 'post', path: '/logout', tag: 'Auth', summary: 'Sign out', public: true,
    handler: async (req, res) => {
      const token = (req.cookies as Record<string, string> | undefined)?.[SESSION_COOKIE];
      if (token) await sessions.destroy(token);
      res.clearCookie(SESSION_COOKIE, { ...cookieOpts, maxAge: undefined });
      res.json({ ok: true });
    },
  });

  mount(r, '/auth', {
    method: 'get', path: '/me', tag: 'Auth', summary: 'Current session',
    handler: async (req, res) => {
      const s = req.session!;
      res.json({ email: s.email, selectedCompany: s.selectedCompany, idleMinutes: await sessions.idleMinutes() });
    },
  });

  mount(r, '/auth', {
    method: 'get', path: '/mobile-link', tag: 'Auth', summary: 'LAN mobile URLs for sharing with phones on Wi-Fi',
    handler: async (_req, res) => {
      const proto = env.COOKIE_SECURE ? 'https' : 'http';
      const nets = networkInterfaces();
      const urls: string[] = [];
      for (const ifaces of Object.values(nets)) {
        for (const info of ifaces ?? []) {
          if (info.family === 'IPv4' && !info.internal && !info.address.startsWith('169.254.')) {
            urls.push(`${proto}://${info.address}:${env.PORT}/mobile`);
          }
        }
      }
      res.json({ port: env.PORT, urls });
    },
  });

  mount(r, '/auth', {
    method: 'post', path: '/change-password', tag: 'Auth', summary: 'Change password (other sessions are signed out)',
    body: changePasswordSchema, pre: [loginLimiter],
    handler: async (req, res) => {
      const b = req.body as z.infer<typeof changePasswordSchema>;
      await auth.changePassword(req.session!.accountId, b.currentPassword, b.newPassword);
      await sessions.destroyAllFor(req.session!.accountId, req.session!.id);
      res.json({ ok: true });
    },
  });

  const timeoutBody = z.object({ minutes: z.number().int().min(5).max(24 * 60) });
  mount(r, '/auth', {
    method: 'put', path: '/session-timeout', tag: 'Auth', summary: 'Set idle session timeout (minutes)', body: timeoutBody,
    handler: async (req, res) => {
      const { minutes } = req.body as z.infer<typeof timeoutBody>;
      await sessions.setIdleMinutes(minutes);
      res.json({ idleMinutes: minutes });
    },
  });

  mount(r, '/companies', {
    method: 'get', path: '/', tag: 'Companies', summary: 'Companies for the selector (name + financial year)',
    handler: async (req, res) => {
      const out: CompanySummary[] = [];
      for (const code of COMPANY_CODES) {
        const db = registry.company(code);
        const [profile, fy] = await Promise.all([db.companyProfile.findFirst(), db.financialYear.findFirst({ where: { isCurrent: true } })]);
        out.push({
          code,
          name: profile?.name ?? COMPANY_DEFAULTS[code].name,
          financialYear: fy?.label ?? '-',
          chipColor: profile?.chipColor ?? COMPANY_DEFAULTS[code].chipColor,
        });
      }
      const acct = await registry.system().authAccount.findUnique({ where: { id: req.session!.accountId } });
      res.json({ companies: out, lastCompany: acct?.lastCompany ?? null, selected: req.session!.selectedCompany });
    },
  });

  // Switch Company: changes the session's company, no re-login (BR-02, FR-A3).
  mount(r, '/companies', {
    method: 'post', path: '/:code/select', tag: 'Companies', summary: 'Select / switch company',
    params: z.object({ code: companyCodeSchema }),
    handler: async (req, res) => {
      const code = req.params.code as CompanyCode;
      const s = req.session!;
      await sessions.selectCompany(s.id, s.accountId, code);
      res.json({ selected: code });
    },
  });

  return r;
}

const profileBody = z.object({
  name: z.string().trim().min(1).max(120),
  addressLines: z.array(z.string().trim().max(120)).max(6),
  email: z.string().trim().email().optional().or(z.literal('')),
  phones: z.array(z.string().trim().max(20)).max(5),
  gstin: z.string().trim().toUpperCase().regex(/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/).optional().or(z.literal('')),
  stateCode: z.string().trim().min(1).max(3),
  bankName: z.string().trim().max(80).optional(),
  bankAccount: z.string().trim().max(40).optional(),
  bankIfsc: z.string().trim().max(15).optional(),
  bankBranch: z.string().trim().max(80).optional(),
  terms: z.string().max(2000).optional(),
  logoDataUrl: z.string().max(400_000).regex(/^data:image\/(png|jpeg|svg\+xml);base64,/).optional().or(z.literal('')),
});

export function companyProfileRoutes(): Router {
  const r = Router();
  mount(r, '/company', {
    method: 'get', path: '/', tag: 'Company', summary: 'Company details of the selected company',
    handler: async (req, res) => {
      const p = await req.db!.companyProfile.findFirst();
      if (!p) throw notFound('Company profile not seeded');
      res.json(p);
    },
  });
  mount(r, '/company', {
    method: 'put', path: '/', tag: 'Company', summary: 'Alter company details (FR-L1)', body: profileBody,
    handler: async (req, res) => {
      const b = req.body as z.infer<typeof profileBody>;
      const db = req.db!;
      const before = await db.companyProfile.findFirst();
      if (!before) throw conflict('Company profile not seeded');
      const row = await db.$transaction(async (tx) => {
        const u = await tx.companyProfile.update({
          where: { id: before.id },
          data: { ...b, email: b.email || null, gstin: b.gstin || null, logoDataUrl: b.logoDataUrl === undefined ? undefined : b.logoDataUrl || null },
        });
        await writeAudit(tx, { entity: 'Company', entityId: String(u.id), action: 'UPDATE', staffName: req.staffName, before: { ...before, logoDataUrl: undefined }, after: { ...u, logoDataUrl: undefined } });
        return u;
      });
      res.json(row);
    },
  });
  return r;
}
