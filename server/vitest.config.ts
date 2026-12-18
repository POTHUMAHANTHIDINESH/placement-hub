import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    fileParallelism: false, // tests share one Postgres + Redis
    testTimeout: 30000,
    env: {
      NODE_ENV: 'test',
      DATABASE_URL: process.env.DATABASE_URL ?? 'postgres://postgres:postgres@localhost:5432/placementhub_test',
      REDIS_URL: process.env.REDIS_URL ?? 'redis://localhost:6379/1',
      BCRYPT_ROUNDS: '4',
      JWT_SECRET: 'test-secret',
    },
  },
});
