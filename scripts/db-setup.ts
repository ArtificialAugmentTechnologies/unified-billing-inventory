import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { config as loadDotenv } from 'dotenv';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
loadDotenv({ path: [resolve(rootDir, '.env')] });

function findMysqlExe(): string {
  const candidates = [
    'C:\\Program Files\\MySQL\\MySQL Server 8.0\\bin\\mysql.exe',
    'mysql',
  ];
  return candidates.find((c) => c === 'mysql' || existsSync(c)) ?? 'mysql';
}

function run(cmd: string, args: string[], extraEnv: Record<string, string> = {}): void {
  const r = spawnSync(cmd, args, {
    cwd: rootDir,
    stdio: 'inherit',
    shell: true,
    env: { ...process.env, ...extraEnv },
  });
  if (r.status !== 0) process.exit(r.status ?? 1);
}

const mysqlExe = findMysqlExe();
const sqlPath = resolve(rootDir, 'scripts/db-init.sql');
const sql = readFileSync(sqlPath, 'utf8');

const sysUrl = process.env.DATABASE_URL_SYSTEM;
if (!sysUrl) throw new Error('DATABASE_URL_SYSTEM is not set in .env');
const parsed = new URL(sysUrl);

console.log('1/4 Initializing MySQL databases (utf8mb4_unicode_ci)...');
const initRes = spawnSync(
  mysqlExe,
  [
    '-h', parsed.hostname,
    '-P', parsed.port || '3306',
    '-u', decodeURIComponent(parsed.username),
    `-p${decodeURIComponent(parsed.password)}`,
    '-e', sql,
  ],
  { stdio: 'inherit' },
);
if (initRes.status !== 0) process.exit(initRes.status ?? 1);

console.log('2/4 Generating Prisma clients...');
run('pnpm', ['--filter', '@ubi/api', 'prisma:generate']);

console.log('3/4 Deploying Prisma migrations to all 3 MySQL databases...');
run('pnpm', ['--filter', '@ubi/api', 'migrate:deploy']);

console.log('4/4 Seeding all 3 MySQL databases...');
run('pnpm', ['--filter', '@ubi/api', 'seed', '--', '--sample']);

console.log('db:setup completed.');
