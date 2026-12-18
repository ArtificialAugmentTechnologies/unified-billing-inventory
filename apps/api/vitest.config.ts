import { config as loadDotenv } from 'dotenv';
import { defineConfig } from 'vitest/config';

loadDotenv({ path: ['../../.env', '.env'], quiet: true });

function buildTestUrl(db: string): string {
  const sysUrl = process.env.DATABASE_URL_SYSTEM;
  let host = process.env.TEST_MYSQL_HOST ?? '127.0.0.1';
  let port = process.env.TEST_MYSQL_PORT ?? '3306';
  let user = process.env.TEST_MYSQL_USER ?? 'root';
  let pass = process.env.TEST_MYSQL_PASSWORD ?? '';
  if (!pass && sysUrl) {
    try {
      const parsed = new URL(sysUrl);
      host = parsed.hostname || host;
      port = parsed.port || port;
      user = decodeURIComponent(parsed.username || user);
      pass = decodeURIComponent(parsed.password || '');
    } catch {
      // ignore invalid URL; fallback to env vars
    }
  }
  const auth = pass ? `${encodeURIComponent(user)}:${encodeURIComponent(pass)}` : encodeURIComponent(user);
  return `mysql://${auth}@${host}:${port}/${db}?connection_limit=10&pool_timeout=20`;
}

export default defineConfig({
  test: {
    environment: 'node',
    globalSetup: ['./tests/global-setup.ts'],
    testTimeout: 30_000,
    hookTimeout: 120_000,
    fileParallelism: false,
    env: {
      NODE_ENV: 'test',
      DB_PROVIDER: 'mysql',
      DATABASE_URL_SYSTEM: buildTestUrl('ubi_test_system'),
      DATABASE_URL_ANGALAMMAN: buildTestUrl('ubi_test_angalamman'),
      DATABASE_URL_BHAGAVATHI: buildTestUrl('ubi_test_bhagavathi'),
      LOCKOUT_MAX_ATTEMPTS: '5',
    },
  },
});
