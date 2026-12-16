import type { PGliteOptions } from '@electric-sql/pglite';

/** Match the API's node-postgres type parsing (see apps/api/src/db.ts). */
export const parsers: PGliteOptions['parsers'] = {
  20: (v: string) => Number(v), // int8 -> number
  1082: (v: string) => v, // date -> 'YYYY-MM-DD'
  1700: (v: string) => v, // numeric -> string, as node-postgres returns it
};

export const DEMO_ENV = {
  NODE_ENV: 'development',
  PUBLIC_API_URL: 'https://api.demo.invalid',
  CORS_ORIGINS: '*',
  // Throwaway values for a self-contained demo that runs in the viewer's browser. They protect
  // nothing real and are never used by a deployed environment.
  JWT_SECRET: 'browser-demo-only-jwt-secret-not-for-any-server',
  STORAGE_SIGNING_SECRET: 'browser-demo-only-storage',
  MOCK_PAYMENT_WEBHOOK_SECRET: 'browser-demo-only-webhook',
  PAYMENT_PROVIDER: 'mock',
  RUN_JOBS: 'false',
  LOG_LEVEL: 'warn',
  ADMIN_MFA_REQUIRED: 'true',
  RATE_LIMIT_MAX: '100000',
  AUTH_RATE_LIMIT_MAX: '100000',
  ROUTE_RATE_LIMIT_SCALE: '1000',
  APP_RETURN_URL: 'creatormarketplace://checkout/return',
} as const;

/**
 * The demo uses a PGlite build without extension bundles. pgcrypto is not used by the schema
 * (gen_random_uuid is built in) and citext only types users.email, which the API already
 * lower-cases on input, so plain text behaves the same here.
 */
export function demoMigration(sql: string) {
  return sql
    .replace(/^CREATE EXTENSION IF NOT EXISTS (pgcrypto|citext);$/gm, '-- $& (not needed in the browser demo)')
    .replace(/\bemail citext\b/g, 'email text');
}

export interface DemoData {
  seededAt: string;
  migrations: string[];
  tables: Record<string, unknown[]>;
  sequences: Record<string, number | null>;
  files: Record<string, string>;
}
