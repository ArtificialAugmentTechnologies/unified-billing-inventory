import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startEmbedded } from '../scripts/pg';

const SCHEMAS = [
  { db: 't_system', schema: 'prisma/system/schema.prisma' },
  { db: 't_angalamman', schema: 'prisma/company/schema.prisma' },
  { db: 't_bhagavathi', schema: 'prisma/company/schema.prisma' },
];

/** Fresh real PostgreSQL per test run: three databases, migrated with the real migrations. */
export default async function setup(): Promise<() => Promise<void>> {
  if (process.platform === 'win32' && !String(process.env.PATH ?? '').toLowerCase().includes('system32')) {
    process.env.PATH = `${process.env.PATH ?? ''};C:\\Windows\\System32`;
  }
  const dir = mkdtempSync(join(tmpdir(), 'ubi-pg-'));
  const pg = await startEmbedded({ dataDir: join(dir, 'data'), port: 54330, databases: SCHEMAS.map((s) => s.db) });
  for (const s of SCHEMAS) {
    const url = pg.urlFor(s.db);
    const r = spawnSync('pnpm', ['exec', 'prisma', 'migrate', 'deploy', '--schema', s.schema], {
      shell: true, encoding: 'utf8', env: { ...process.env, DATABASE_URL: url, DIRECT_URL: url },
    });
    if (r.status !== 0) throw new Error(`migrate failed for ${s.db}: ${r.stdout}\n${r.stderr}`);
  }
  return async () => {
    await pg.stop();
    try { rmSync(dir, { recursive: true, force: true }); } catch { /* ignore locked files on Windows */ }
  };
}
