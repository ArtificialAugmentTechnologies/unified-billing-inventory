import { spawnSync } from 'node:child_process';
import { loadEnv, companyUrls, systemUrls } from '../src/config';

/** Apply Prisma migrations to the system DB and to BOTH company DBs (same schema for both companies). */
const mode = process.argv[2] === 'dev' ? 'dev' : 'deploy';
const only = ['system', 'ANGALAMMAN', 'BHAGAVATHI'].includes(process.argv[3] ?? '') ? process.argv[3] : undefined;
const extra = process.argv.slice(only ? 4 : 3); // e.g. --name init
const env = loadEnv();

const targets: { name: string; schema: string; url: string; directUrl: string }[] = [
  { name: 'system', schema: 'prisma/system/schema.prisma', ...systemUrls(env) },
  { name: 'ANGALAMMAN', schema: 'prisma/company/schema.prisma', ...companyUrls('ANGALAMMAN', env) },
  { name: 'BHAGAVATHI', schema: 'prisma/company/schema.prisma', ...companyUrls('BHAGAVATHI', env) },
];

for (const t of targets) {
  if (only && only !== t.name) continue;
  console.log(`\n== migrate ${mode}: ${t.name}`);
  const args = ['prisma', 'migrate', mode, '--schema', t.schema];
  if (mode === 'dev') args.push('--skip-generate', ...extra);
  const r = spawnSync('pnpm', ['exec', ...args], {
    stdio: 'inherit',
    shell: true,
    env: { ...process.env, DATABASE_URL: t.directUrl, DIRECT_URL: t.directUrl },
  });
  if (r.status !== 0) process.exit(r.status ?? 1);
}
