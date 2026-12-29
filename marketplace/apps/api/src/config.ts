import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(4000),
  HOST: z.string().default('0.0.0.0'),
  DATABASE_URL: z.string().default('postgres://cm:cm@localhost:5432/creator_marketplace'),
  PUBLIC_API_URL: z.string().url().default('http://localhost:4000'),
  CORS_ORIGINS: z.string().default('http://localhost:3000,http://localhost:8081,http://localhost:19006'),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  /** How long a TOTP sign-in keeps admin access across token refreshes. */
  /** Encrypts authenticator keys at rest. Required in production; derived from JWT_SECRET otherwise. */
  DATA_ENCRYPTION_KEY: z.preprocess((v) => (v === '' ? undefined : v), z.string().min(32).optional()),
  ADMIN_MFA_SESSION_HOURS: z.coerce.number().min(1).max(24).default(8),
  ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().default(15 * 60),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().min(1).default(30),
  /** Absolute session lifetime in days since sign-in. A refresh cannot extend a session past it; the person signs in again. */
  SESSION_MAX_DAYS: z.coerce.number().min(1).max(365).default(90),
  ADMIN_MFA_REQUIRED: z
    .enum(['true', 'false'])
    .default('true')
    .transform((v) => v === 'true'),
  STORAGE_DRIVER: z.enum(['local']).default('local'),
  STORAGE_DIR: z.string().default('./storage-data'),
  STORAGE_SIGNING_SECRET: z.string().min(16),
  PAYMENT_PROVIDER: z.enum(['mock', 'none']).default('mock'),
  MOCK_PAYMENT_WEBHOOK_SECRET: z.string().min(16).optional(),
  APP_RETURN_URL: z.string().default('zinfluence://checkout/return'),
  EMAIL_DRIVER: z.enum(['log', 'resend']).default('log'),
  /** Server secret. Only ever set in the host's secret store, never in a file in the repository. */
  RESEND_API_KEY: z.preprocess((v) => (v === '' ? undefined : v), z.string().min(10).optional()),
  /** Sender address on a domain verified with the email provider, for example "Zinfluence <no-reply@example.com>". */
  EMAIL_FROM: z.preprocess((v) => (v === '' ? undefined : v), z.string().min(5).optional()),
  /** Where replies go, for example support@your-domain. Without it, replies go to the sender address. */
  EMAIL_REPLY_TO: z.preprocess((v) => (v === '' ? undefined : v), z.string().min(5).optional()),
  /** Signing secret of the Resend webhook (starts with whsec_). A server secret. Bounces and spam complaints need it. */
  RESEND_WEBHOOK_SECRET: z.preprocess((v) => (v === '' ? undefined : v), z.string().min(16).optional()),
  /** Old Resend webhook secret, kept only while rotating (remove it after a day). Needs RESEND_WEBHOOK_SECRET too. */
  RESEND_WEBHOOK_SECRET_PREVIOUS: z.preprocess((v) => (v === '' ? undefined : v), z.string().min(16).optional()),
  /** Refuse passwords found in public breach data (Have I Been Pwned range service, only a 5 character hash prefix is sent). */
  PASSWORD_BREACH_CHECK: z.enum(['true', 'false']).default('false').transform((v) => v === 'true'),
  /** Didit hosted ID check. Set all three or none. Server secrets, only in the host's secret store. */
  DIDIT_API_KEY: z.preprocess((v) => (v === '' ? undefined : v), z.string().min(10).optional()),
  DIDIT_WORKFLOW_ID: z.preprocess((v) => (v === '' ? undefined : v), z.string().min(8).optional()),
  DIDIT_WEBHOOK_SECRET: z.preprocess((v) => (v === '' ? undefined : v), z.string().min(8).optional()),
  /** Old Didit webhook secret, kept only while rotating (remove it after a day). Needs DIDIT_WEBHOOK_SECRET too. */
  DIDIT_WEBHOOK_SECRET_PREVIOUS: z.preprocess((v) => (v === '' ? undefined : v), z.string().min(8).optional()),
  /** Where Didit sends the person after the check, so the app can reopen. */
  DIDIT_RETURN_URL: z.string().default('zinfluence://legal'),
  PHONE_DRIVER: z.enum(['log', 'twilio']).default('log'),
  /** Twilio credentials: server secrets, only in the host's secret store. */
  TWILIO_ACCOUNT_SID: z.preprocess((v) => (v === '' ? undefined : v), z.string().min(10).optional()),
  TWILIO_AUTH_TOKEN: z.preprocess((v) => (v === '' ? undefined : v), z.string().min(10).optional()),
  TWILIO_SMS_FROM: z.preprocess((v) => (v === '' ? undefined : v), z.string().min(3).optional()),
  TWILIO_WHATSAPP_FROM: z.preprocess((v) => (v === '' ? undefined : v), z.string().min(5).optional()),
  TWILIO_WHATSAPP_CONTENT_SID: z.preprocess((v) => (v === '' ? undefined : v), z.string().min(5).optional()),
  PUSH_DRIVER: z.enum(['log', 'expo']).default('log'),
  ANALYTICS_HASH_SECRET: z.string().min(8).default('dev-analytics-secret'),
  RATE_LIMIT_MAX: z.coerce.number().default(300),
  /**
   * How many reverse proxies (load balancer, CDN) sit in front of the API. 0 = none: the
   * X-Forwarded-For header is ignored, so a client cannot fake its address to dodge rate limits.
   * Set it to the exact number of proxies you run, never higher.
   */
  TRUST_PROXY: z.coerce.number().int().min(0).max(5).default(0),
  /** Multiplier for the fixed per-route limits (uploads, messages, checkout…). 1 in production. */
  ROUTE_RATE_LIMIT_SCALE: z.coerce.number().min(1).default(1),
  /** Longest time a client may take to send one request, in ms. 0 turns the limit off (not advised). Large uploads need minutes on slow networks. */
  REQUEST_TIMEOUT_MS: z.coerce.number().int().min(0).default(300_000),
  /**
   * Per-IP limit for provider webhook routes (payments, ID check, email events). These routes are not signed in,
   * and an HMAC costs CPU, so they are not left unlimited. Providers send from few addresses and retry on 429,
   * so the default is generous.
   */
  WEBHOOK_RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(600),
  /** Largest webhook body accepted, in bytes. Provider events are small JSON; the general limit is 1 MiB. */
  WEBHOOK_BODY_LIMIT_BYTES: z.coerce.number().int().min(1024).default(262_144),
  /** Per-IP limit for sign-in, registration and code endpoints. */
  AUTH_RATE_LIMIT_MAX: z.coerce.number().default(20),
  /** Optional https endpoint that receives scrubbed error reports (monitoring service or chat webhook). */
  ERROR_WEBHOOK_URL: z.string().url().startsWith('https://').optional(),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'silent']).optional(),
  /** Optional, server only. Enables AI advisory notes for reviewers when the admin also turns them on. */
  ANTHROPIC_API_KEY: z.preprocess((v) => (v === '' ? undefined : v), z.string().min(10).optional()),
  /**
   * UAE PASS sign-in. Off until the platform has been onboarded by UAE PASS and issued credentials.
   * staging = stg-id.uaepass.ae (test accounts only), production = id.uaepass.ae.
   */
  UAEPASS_MODE: z.enum(['off', 'staging', 'production']).default('off'),
  UAEPASS_CLIENT_ID: z.preprocess((v) => (v === '' ? undefined : v), z.string().optional()),
  UAEPASS_CLIENT_SECRET: z.preprocess((v) => (v === '' ? undefined : v), z.string().optional()),
  /** Must match the redirect URL registered with UAE PASS. Defaults to PUBLIC_API_URL + /v1/auth/uaepass/callback. */
  UAEPASS_REDIRECT_URI: z.preprocess((v) => (v === '' ? undefined : v), z.string().url().optional()),
  /** Where the browser is sent after the callback so the app can finish sign-in. */
  UAEPASS_APP_RETURN_URL: z.string().default('zinfluence://uaepass'),
  RUN_JOBS: z
    .enum(['true', 'false'])
    .default('true')
    .transform((v) => v === 'true'),
});

export type Config = z.infer<typeof schema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    const msg = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Invalid environment configuration:\n${msg}`);
  }
  const cfg = parsed.data;
  const host = new URL(cfg.PUBLIC_API_URL).hostname;
  const localHost =
    host === 'localhost' || /^127\.|^10\.|^192\.168\.|^172\.(1[6-9]|2\d|3[01])\./.test(host) || /\.(local|test|invalid|localhost)$/.test(host);
  // Every safety rail below depends on NODE_ENV, so a public deployment must not run without it.
  if (cfg.NODE_ENV !== 'production' && !localHost) {
    throw new Error('PUBLIC_API_URL is a public address but NODE_ENV is not "production". Set NODE_ENV=production on any server reachable from the internet.');
  }
  if (cfg.NODE_ENV === 'production') {
    const problems: string[] = [];
    const secrets: Record<string, string> = {
      JWT_SECRET: cfg.JWT_SECRET,
      STORAGE_SIGNING_SECRET: cfg.STORAGE_SIGNING_SECRET,
      ANALYTICS_HASH_SECRET: cfg.ANALYTICS_HASH_SECRET,
      DATA_ENCRYPTION_KEY: cfg.DATA_ENCRYPTION_KEY ?? '',
    };
    for (const [name, value] of Object.entries(secrets)) {
      if (value.length < 32) problems.push(`${name} must be at least 32 random characters (openssl rand -hex 32)`);
      if (/change-me|dev-analytics-secret|example|password/i.test(value)) problems.push(`${name} is still a placeholder value`);
    }
    if (new Set(Object.values(secrets)).size !== Object.keys(secrets).length) problems.push('JWT_SECRET, STORAGE_SIGNING_SECRET, ANALYTICS_HASH_SECRET and DATA_ENCRYPTION_KEY must all be different');
    if (cfg.EMAIL_DRIVER === 'log') problems.push('EMAIL_DRIVER must be "resend": the log driver sends no email, so nobody would receive a sign-up code');
    if (!cfg.RESEND_WEBHOOK_SECRET) problems.push('RESEND_WEBHOOK_SECRET must be set, so bounces and spam complaints stop further mail to that address');
    if (!cfg.PASSWORD_BREACH_CHECK) problems.push('PASSWORD_BREACH_CHECK must be "true": passwords found in public breaches must be refused');
    if (!env.DATABASE_URL) problems.push('DATABASE_URL must be set');
    else if (/\/\/cm:cm@/.test(cfg.DATABASE_URL)) problems.push('DATABASE_URL still uses the local development password');
    if (!cfg.PUBLIC_API_URL.startsWith('https://')) problems.push('PUBLIC_API_URL must use https');
    for (const origin of cfg.CORS_ORIGINS.split(',').map((s) => s.trim())) {
      if (!origin.startsWith('https://')) problems.push(`CORS_ORIGINS entry "${origin}" must be an https address`);
    }
    if (problems.length) throw new Error(`Refusing to start in production:\n- ${problems.join('\n- ')}`);
  }
  // Hard safety rails (spec §10.1, §28): the mock provider can never run in production.
  if (cfg.NODE_ENV === 'production' && cfg.PAYMENT_PROVIDER === 'mock') {
    throw new Error('MockPaymentProvider must never be enabled in production. Set PAYMENT_PROVIDER to an approved provider or "none".');
  }
  if (cfg.PAYMENT_PROVIDER === 'mock' && !cfg.MOCK_PAYMENT_WEBHOOK_SECRET) {
    throw new Error('MOCK_PAYMENT_WEBHOOK_SECRET is required when PAYMENT_PROVIDER=mock');
  }
  if (cfg.EMAIL_DRIVER === 'resend' && (!cfg.RESEND_API_KEY || !cfg.EMAIL_FROM)) {
    throw new Error('RESEND_API_KEY and EMAIL_FROM are required when EMAIL_DRIVER is "resend"');
  }
  if (cfg.PHONE_DRIVER === 'twilio' && (!cfg.TWILIO_ACCOUNT_SID || !cfg.TWILIO_AUTH_TOKEN || (!cfg.TWILIO_SMS_FROM && !(cfg.TWILIO_WHATSAPP_FROM && cfg.TWILIO_WHATSAPP_CONTENT_SID)))) {
    throw new Error('PHONE_DRIVER "twilio" needs TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and a sender (TWILIO_SMS_FROM, or TWILIO_WHATSAPP_FROM with TWILIO_WHATSAPP_CONTENT_SID)');
  }
  const didit = [cfg.DIDIT_API_KEY, cfg.DIDIT_WORKFLOW_ID, cfg.DIDIT_WEBHOOK_SECRET].filter(Boolean).length;
  if (didit !== 0 && didit !== 3) {
    throw new Error('DIDIT_API_KEY, DIDIT_WORKFLOW_ID and DIDIT_WEBHOOK_SECRET must all be set, or none');
  }
  for (const [name, cur, prev] of [
    ['RESEND_WEBHOOK_SECRET', cfg.RESEND_WEBHOOK_SECRET, cfg.RESEND_WEBHOOK_SECRET_PREVIOUS],
    ['DIDIT_WEBHOOK_SECRET', cfg.DIDIT_WEBHOOK_SECRET, cfg.DIDIT_WEBHOOK_SECRET_PREVIOUS],
  ] as const) {
    if (prev && !cur) throw new Error(`${name}_PREVIOUS needs ${name} to be set`);
    if (prev && prev === cur) throw new Error(`${name}_PREVIOUS must differ from ${name}`);
  }
  if (cfg.UAEPASS_MODE !== 'off' && (!cfg.UAEPASS_CLIENT_ID || !cfg.UAEPASS_CLIENT_SECRET)) {
    throw new Error('UAEPASS_CLIENT_ID and UAEPASS_CLIENT_SECRET are required when UAEPASS_MODE is not "off"');
  }
  if (cfg.NODE_ENV === 'production' && cfg.UAEPASS_MODE === 'staging') {
    throw new Error('UAE PASS staging must not be used in production');
  }
  if (cfg.NODE_ENV === 'production' && !cfg.ADMIN_MFA_REQUIRED) {
    throw new Error('ADMIN_MFA_REQUIRED cannot be disabled in production');
  }
  return cfg;
}
