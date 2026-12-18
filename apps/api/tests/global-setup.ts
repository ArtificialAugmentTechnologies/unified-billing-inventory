import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';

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
  const dropCreateSql = SCHEMAS.map(
    (s) => `DROP DATABASE IF EXISTS \`${s.db}\`; CREATE DATABASE \`${s.db}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;`,
  ).join(' ');

  const init = spawnSync(mysqlExe, ['-h', '127.0.0.1', '-P', '3306', '-u', 'root', '-p7319', '-e', dropCreateSql], {
    encoding: 'utf8',
  });
  if (init.status !== 0) {
    throw new Error(`MySQL test DB init failed: ${init.stdout}\n${init.stderr}`);
  }

  for (const s of SCHEMAS) {
    const url = `mysql://root:7319@127.0.0.1:3306/${s.db}`;
    const r = spawnSync('pnpm', ['exec', 'prisma', 'migrate', 'deploy', '--schema', s.schema], {
      shell: true,
      encoding: 'utf8',
      env: { ...process.env, DATABASE_URL: url },
    });
    if (r.status !== 0) throw new Error(`migrate failed for ${s.db}: ${r.stdout}\n${r.stderr}`);
  }

  return async () => {
    // Leave test DBs or drop them cleanly
  };
}
