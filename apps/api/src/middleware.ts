import { BlockList, isIP } from 'node:net';
import type { ErrorRequestHandler, RequestHandler } from 'express';
import { ZodError } from 'zod';
import type { Logger } from 'pino';
import { COMPANY_CODES } from '@ubi/shared';
import type { CompanyCode } from '@ubi/shared';
import { HttpError, forbidden, unauthorized } from './http';
import type { DbRegistry } from './db';
import type { SessionService } from './services/session';
import './types';

export const SESSION_COOKIE = 'ubi_session';

/** Only LAN clients may reach the API (shop-LAN-only deployment). */
export function ipAllowList(cidrs: string, exemptPaths: string[] = []): RequestHandler {
  const list = new BlockList();
  for (const c of cidrs.split(',').map((s) => s.trim()).filter(Boolean)) {
    const [addr, prefix] = c.split('/');
    const fam = isIP(addr ?? '');
    if (!addr || !prefix || fam === 0) throw new Error(`Invalid CIDR: ${c}`);
    list.addSubnet(addr, Number(prefix), fam === 6 ? 'ipv6' : 'ipv4');
  }
  return (req, _res, next) => {
    if (exemptPaths.includes(req.path)) return next();
    let ip = req.socket.remoteAddress ?? '';
    if (ip.startsWith('::ffff:')) ip = ip.slice(7);
    const fam = isIP(ip);
    if (fam === 0 || !list.check(ip, fam === 6 ? 'ipv6' : 'ipv4')) {
      return next(forbidden('Access is limited to the shop network'));
    }
    next();
  };
}

/** Reject cross-site state-changing requests (defence in depth on top of SameSite cookies). */
export const sameOriginGuard: RequestHandler = (req, _res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const origin = req.headers.origin;
  if (origin) {
    try {
      if (new URL(origin).host !== req.headers.host) return next(forbidden('Cross-origin request blocked'));
    } catch {
      return next(forbidden('Bad origin'));
    }
  } else if (req.headers.referer && req.path !== '/whatsapp/webhook') {
    try {
      if (new URL(req.headers.referer).host !== req.headers.host) return next(forbidden('Cross-origin referer blocked'));
    } catch {
      return next(forbidden('Bad referer'));
    }
  }
  next();
};

/** Optional staff name (BR-13) sent by the UI as X-Staff-Name (URI encoded). */
export const staffNameReader: RequestHandler = (req, _res, next) => {
  const raw = req.header('x-staff-name');
  if (raw) {
    try {
      const v = decodeURIComponent(raw).trim().slice(0, 80);
      if (v) req.staffName = v;
    } catch {
      /* ignore malformed header */
    }
  }
  next();
};

export function loadSession(sessions: SessionService): RequestHandler {
  return async (req, _res, next) => {
    const token = (req.cookies as Record<string, string> | undefined)?.[SESSION_COOKIE];
    if (token) {
      const s = await sessions.resolve(token);
      if (s) req.session = s;
    }
    next();
  };
}

export const requireAuth: RequestHandler = (req, _res, next) => {
  if (!req.session) return next(unauthorized());
  next();
};

/** Resolves the company DB from the SESSION only. Never from body/query/params. */
export function requireCompany(registry: DbRegistry): RequestHandler {
  return (req, _res, next) => {
    if (!req.session) return next(unauthorized());
    const code = req.session.selectedCompany;
    if (!code || !COMPANY_CODES.includes(code)) {
      return next(new HttpError(409, 'NO_COMPANY', 'Select a company first'));
    }
    req.company = code as CompanyCode;
    req.db = registry.company(code);
    next();
  };
}

export function errorHandler(logger: Logger): ErrorRequestHandler {
  return (err, req, res, _next) => {
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: { code: err.code, message: err.message, details: err.details } });
      return;
    }
    if (err instanceof ZodError) {
      res.status(422).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Validation failed',
          details: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
        },
      });
      return;
    }
    const e = err as { type?: string; status?: number };
    if (e.type === 'entity.parse.failed') {
      res.status(400).json({ error: { code: 'BAD_JSON', message: 'Malformed JSON body' } });
      return;
    }
    logger.error({ err, url: req.originalUrl }, 'unhandled error');
    res.status(500).json({ error: { code: 'INTERNAL', message: 'Something went wrong' } });
  };
}
