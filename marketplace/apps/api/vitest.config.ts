import { defineConfig } from 'vitest/config';
export default defineConfig({
  test: {
    // Integration tests share one Postgres test database; run files serially.
    fileParallelism: false,
    testTimeout: 20000,
    hookTimeout: 30000,
    env: {
      NODE_ENV: 'test',
      DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgres://cm:cm@localhost:5432/creator_marketplace_test',
      JWT_SECRET: 'test-jwt-secret-test-jwt-secret-1234567890',
      STORAGE_SIGNING_SECRET: 'test-storage-secret-1234567890',
      MOCK_PAYMENT_WEBHOOK_SECRET: 'test-webhook-secret-1234567890',
      ANALYTICS_HASH_SECRET: 'test-analytics-secret',
      PAYMENT_PROVIDER: 'mock',
      STORAGE_DIR: '/tmp/cm-test-storage',
      PUBLIC_API_URL: 'http://localhost:4000',
      RATE_LIMIT_MAX: '100000',
      AUTH_RATE_LIMIT_MAX: '100000',
      ROUTE_RATE_LIMIT_SCALE: '1000',
    },
  },
});
