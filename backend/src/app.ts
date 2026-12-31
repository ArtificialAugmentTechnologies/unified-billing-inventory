import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import express from 'express';
import type { Express } from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { rateLimit } from 'express-rate-limit';
import { pinoHttp } from 'pino-http';
import swaggerUi from 'swagger-ui-express';
import { OpenApiGeneratorV3 } from '@asteasolutions/zod-to-openapi';
import type { Logger } from 'pino';
import type { Env } from './config';
import { COMPANY_CODES } from '@ubi/shared';
import type { DbRegistry } from './db';
import { registry as openApiRegistry } from './api';
import { errorHandler, ipAllowList, loadSession, requireAuth, requireCompany, sameOriginGuard, staffNameReader } from './middleware';
import { HttpError } from './http';
import { AuthService } from './services/auth';
import { SessionService } from './services/session';
import { authRoutes, companyProfileRoutes } from './modules/auth';
import { ledgerRoutes } from './modules/ledgers';
import { itemRoutes } from './modules/items';
import { barcodeRoutes } from './modules/barcodes';
import { masterRoutes } from './modules/masters';
import { billRoutes } from './modules/bills';
import { stockProductionRoutes } from './modules/stockProduction';
import { voucherRoutes } from './modules/vouchers';
import { reportRoutes } from './modules/reports';
import { printShareRoutes } from './modules/printShare';
import { reminderAndAdminRoutes, whatsappWebhookRoutes } from './modules/remindersAdmin';
import { mount } from './api';

export interface AppDeps {
  env: Env;
  registry: DbRegistry;
  logger: Logger;
}

export function buildOpenApiDocument() {
  return new OpenApiGeneratorV3(openApiRegistry.definitions).generateDocument({
    openapi: '3.0.3',
    info: {
      title: 'Unified Billing & Inventory API',
      version: '1.0.0',
      description: 'Sri Angalamman Fittings / Sri Bhagavathi Fittings. All endpoints (except login/health) need the session cookie; company data endpoints also need a selected company.',
    },
    servers: [{ url: '/' }],
  });
}

const PUBLIC_PATHS = new Set(['/auth/login', '/auth/logout', '/health', '/whatsapp/webhook']);

export function createApp({ env, registry, logger }: AppDeps): Express {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', false);

  const sessions = new SessionService(registry.system(), env);
  const auth = new AuthService(registry.system(), env);

  app.use(pinoHttp({ logger, autoLogging: { ignore: (req) => req.url === '/api/v1/health' } }));
  app.use(ipAllowList(env.ALLOWED_CIDRS, ['/api/v1/whatsapp/webhook']));

  const cspDirectives = {
    ...helmet.contentSecurityPolicy.getDefaultDirectives(),
    'img-src': ["'self'", 'data:', 'blob:'],
    'upgrade-insecure-requests': env.COOKIE_SECURE ? [] : null,
  };
  const appHelmet = helmet({
    contentSecurityPolicy: { directives: cspDirectives },
    hsts: env.COOKIE_SECURE ? undefined : false,
  });

  app.use('/api/docs', helmet({ contentSecurityPolicy: false, hsts: false }));
  app.use((req, res, next) => {
    res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=()');
    return req.path.startsWith('/api/docs') ? next() : appHelmet(req, res, next);
  });
  app.use(rateLimit({ windowMs: 60_000, limit: env.NODE_ENV === 'test' ? 100_000 : 600, standardHeaders: true, legacyHeaders: false }));
  app.use(express.json({
    limit: '1mb',
    verify: (req, _res, buf) => {
      (req as { rawBody?: Buffer }).rawBody = buf;
    },
  }));
  app.use(cookieParser());

  const api = express.Router();
  api.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  api.use(sameOriginGuard, staffNameReader, loadSession(sessions));

  mount(api, '', {
    method: 'get', path: '/health', tag: 'Health', summary: 'Liveness + database connectivity', public: true,
    handler: async (_req, res) => {
      const checks: Record<string, boolean> = {};
      try { await registry.system().$queryRaw`SELECT 1`; checks.system = true; } catch { checks.system = false; }
      for (const c of COMPANY_CODES) {
        try { await registry.company(c).$queryRaw`SELECT 1`; checks[c] = true; } catch { checks[c] = false; }
      }
      const ok = Object.values(checks).every(Boolean);
      res.status(ok ? 200 : 503).json({ ok, checks, time: new Date().toISOString() });
    },
  });

  api.use((req, res, next) => (PUBLIC_PATHS.has(req.path) ? next() : requireAuth(req, res, next)));
  api.use(whatsappWebhookRoutes(registry));
  api.use(authRoutes({ env, registry, auth, sessions }));

  // Everything below runs against the company chosen in the SESSION.
  api.use(requireCompany(registry));
  api.use(companyProfileRoutes());
  api.use(ledgerRoutes());
  api.use(itemRoutes());
  api.use(barcodeRoutes());
  api.use(masterRoutes());
  api.use(billRoutes());
  api.use(stockProductionRoutes());
  api.use(voucherRoutes());
  api.use(reportRoutes());
  api.use(printShareRoutes());
  api.use(reminderAndAdminRoutes());
  api.use((_req, _res, next) => next(new HttpError(404, 'NOT_FOUND', 'Unknown endpoint')));

  app.use('/api/v1', api);

  if (env.NODE_ENV !== 'production') {
    const docs = buildOpenApiDocument();
    app.get('/api/openapi.json', (_req, res) => res.json(docs));
    app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(docs));
  }

  // Built web app (served by the same Node process).
  const dist = resolve(process.cwd(), env.WEB_DIST);
  if (existsSync(dist)) {
    app.use(express.static(dist, { index: false, maxAge: '1h' }));
    app.get(/^\/(?!api\/).*/, (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(resolve(dist, 'index.html'));
    });
  }

  app.use(errorHandler(logger));
  return app;
}
