import request from 'supertest';
import type { Agent } from 'supertest';
import { pino } from 'pino';
import { COMPANY_CODES } from '@ubi/shared';
import type { CompanyCode } from '@ubi/shared';
import { loadEnv } from '../src/config';
import { DbRegistry } from '../src/db';
import { createApp } from '../src/app';
import { seedCompany } from '../src/seed/seed';
import { AuthService } from '../src/services/auth';

export const EMAIL = 'owner@example.com';
export const PASSWORD = 'correct-horse-battery';

export interface Harness {
  registry: DbRegistry;
  agent: () => Agent;
  login: (company?: CompanyCode) => Promise<Agent>;
  close: () => Promise<void>;
}

export async function boot(): Promise<Harness> {
  const env = loadEnv();
  const registry = new DbRegistry(env);
  for (const c of COMPANY_CODES) await seedCompany(registry.company(c), c);
  await new AuthService(registry.system(), env).upsertAccount(EMAIL, PASSWORD);
  const app = createApp({ env, registry, logger: pino({ level: 'silent' }) });
  return {
    registry,
    agent: () => request.agent(app),
    login: async (company) => {
      const a = request.agent(app);
      const r = await a.post('/api/v1/auth/login').send({ email: EMAIL, password: PASSWORD });
      if (r.status !== 200) throw new Error(`login failed: ${r.status} ${JSON.stringify(r.body)}`);
      if (company) await a.post(`/api/v1/companies/${company}/select`).expect(200);
      return a;
    },
    close: () => registry.disconnectAll(),
  };
}

export const ledgerBody = (over: Record<string, unknown> = {}) => ({
  name: 'test party', category: 'BUYER', addressLine1: '1 Test Street', stateCode: '33', country: 'India', mobile: '9876500000', ...over,
});

export const itemBody = (unitId: string, over: Record<string, unknown> = {}) => ({
  code: 'it-1', name: 'Test Item', itemType: 'FINISHED', unitId, hsn: '87141090', gstPercent: '18.00', saleRate: '100.00', ...over,
});
