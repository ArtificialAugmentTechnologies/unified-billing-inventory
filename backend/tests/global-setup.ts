import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { config as loadDotenv } from 'dotenv';

loadDotenv({ path: ['.env', '../.env'], quiet: true });

const SCHEMAS = [
  { db: 'ubi_test_system', schema: 'prisma/system/schema.prisma' },
  { db: 'ubi_test_angalamman', schema: 'prisma/company/schema.prisma' },
  { db: 'ubi_test_bhagavathi', schema: 'prisma/company/schema.prisma' },
];

function findMysqlExe(): string {
  const candidates = [
    'C:\\Program Files\\MySQL\\MySQL Server 8.0\\bin\\mysql.exe',
    'mysql',
  ];
  return candidates.find((c) => c === 'mysql' || existsSync(c)) ?? 'mysql';
}

/** Fresh real MySQL databases per test run: three databases, migrated with the real migrations. */
export default async function setup(): Promise<() => Promise<void>> {
  const mysqlExe = findMysqlExe();
  const sysUrl = process.env.DATABASE_URL_SYSTEM;
  const host = sysUrl ? new URL(sysUrl).hostname : (process.env.TEST_MYSQL_HOST ?? '127.0.0.1');
  const port = sysUrl ? (new URL(sysUrl).port || '3306') : (process.env.TEST_MYSQL_PORT ?? '3306');
  const user = sysUrl ? decodeURIComponent(new URL(sysUrl).username) : (process.env.TEST_MYSQL_USER ?? 'root');
  const pass = process.env.TEST_MYSQL_PASSWORD || (sysUrl ? decodeURIComponent(new URL(sysUrl).password) : '');

  const dropCreateSql = SCHEMAS.map(
    (s) => `DROP DATABASE IF EXISTS \`${s.db}\`; CREATE DATABASE \`${s.db}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;`,
  ).join(' ');

  const init = spawnSync(
    mysqlExe,
    ['-h', host, '-P', port, '-u', user, '-e', dropCreateSql],
    {
      encoding: 'utf8',
      env: { ...process.env, MYSQL_PWD: pass },
    },
  );
  if (init.status !== 0) {
    throw new Error(`MySQL test DB init failed: ${init.stdout}\n${init.stderr}`);
  }

  const auth = pass ? `${encodeURIComponent(user)}:${encodeURIComponent(pass)}` : encodeURIComponent(user);
  for (const s of SCHEMAS) {
    const url = `mysql://${auth}@${host}:${port}/${s.db}`;
    const r = spawnSync('pnpm', ['exec', 'prisma', 'migrate', 'deploy', '--schema', s.schema], {
      shell: true,
      encoding: 'utf8',
      env: { ...process.env, DATABASE_URL: url },
    });
    if (r.status !== 0) throw new Error(`migrate failed for ${s.db}: ${r.stdout}\n${r.stderr}`);
  }

  return async () => {
    // Leave test DBs cleanly
  };
}
