import { defineConfig } from 'vitest/config';

const U = (db: string): string => `postgresql://postgres:postgres@127.0.0.1:54330/${db}`;

export default defineConfig({
  test: {
    environment: 'node',
    globalSetup: ['./tests/global-setup.ts'],
    testTimeout: 30_000,
    hookTimeout: 120_000,
    fileParallelism: false,
    env: {
      NODE_ENV: 'test',
      NEON_URL_SYSTEM: U('t_system'),
      NEON_DIRECT_URL_SYSTEM: U('t_system'),
      NEON_URL_ANGALAMMAN: U('t_angalamman'),
      NEON_DIRECT_URL_ANGALAMMAN: U('t_angalamman'),
      NEON_URL_BHAGAVATHI: U('t_bhagavathi'),
      NEON_DIRECT_URL_BHAGAVATHI: U('t_bhagavathi'),
      LOCKOUT_MAX_ATTEMPTS: '5',
    },
  },
});
