import { defineConfig } from 'vitest/config';

const U = (db: string): string => `mysql://root:7319@127.0.0.1:3306/${db}`;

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
      DATABASE_URL_SYSTEM: U('ubi_test_system'),
      DATABASE_URL_ANGALAMMAN: U('ubi_test_angalamman'),
      DATABASE_URL_BHAGAVATHI: U('ubi_test_bhagavathi'),
      LOCKOUT_MAX_ATTEMPTS: '5',
    },
  },
});
