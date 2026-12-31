import { pino } from 'pino';
import { COMPANY_CODES } from '@ubi/shared';
import { env } from '../src/config';
import { DbRegistry } from '../src/db';
import { seedCompany } from '../src/seed/seed';
import { AuthService } from '../src/services/auth';

const e = env();
const registry = new DbRegistry(e);
const sample = process.argv.includes('--sample');
pino({ level: 'info' });

for (const code of COMPANY_CODES) {
  await seedCompany(registry.company(code), code, { sampleData: sample });
  console.log(`seeded ${code}${sample ? ' (with sample items/ledgers)' : ''}`);
}

const email = process.env.SEED_EMAIL || process.env.ADMIN_EMAIL;
const password = process.env.SEED_PASSWORD || process.env.ADMIN_PASSWORD;
if (email && password) {
  if (password.length < 10) throw new Error('SEED_PASSWORD must be at least 10 characters');
  await new AuthService(registry.system(), e).upsertAccount(email.toLowerCase(), password);
  console.log(`login account ready: ${email}`);
} else {
  console.log('SEED_EMAIL / SEED_PASSWORD not set: login account not created');
}
await registry.disconnectAll();
