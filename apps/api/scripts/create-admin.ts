import { env } from '../src/config';
import { DbRegistry } from '../src/db';
import { AuthService } from '../src/services/auth';

/** Creates or resets the single login account. Usage: ADMIN_EMAIL=... ADMIN_PASSWORD=... pnpm create-admin */
const email = process.env.ADMIN_EMAIL?.toLowerCase();
const password = process.env.ADMIN_PASSWORD;
if (!email || !password || password.length < 10) {
  console.error('Set ADMIN_EMAIL and ADMIN_PASSWORD (min 10 chars).');
  process.exit(1);
}
const registry = new DbRegistry(env());
await new AuthService(registry.system(), env()).upsertAccount(email, password);
console.log(`Account ready: ${email}`);
await registry.disconnectAll();
