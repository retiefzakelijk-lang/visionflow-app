import { NoIdentityCheck } from './providers/identity-check';
import { NoLicenceCheck } from './providers/licence-check';
import { randomUUID } from 'node:crypto';
import Fastify, { type FastifyInstance, type FastifyRequest } from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import { ZodError, type ZodType } from 'zod';
import { DealTransitionError, OfferRuleError, hasPermission, type AdminPermission } from '@cm/shared';
import { loadConfig, type Config } from './config';
import { Database } from './db';
import { TokenService } from './auth/tokens';
import { LocalDiskStorage } from './providers/storage/local';
import { MockPaymentProvider } from './providers/payments/mock';
import { UnavailablePaymentProvider } from './providers/payments/none';
import { fileKeyFor } from './auth/secretbox';
import { EncryptedStorage } from './providers/storage/encrypted';
import { ClaudeLicenceReader } from './providers/licence-reader';
import { DiditClient } from './providers/didit';
import { LogEmailProvider, ResendEmailProvider, SuppressionGuard } from './providers/email';
import { LogPhoneProvider, TwilioPhoneProvider } from './providers/phone';
import { ExpoPushProvider, LogPushProvider } from './providers/push';
import { UrlSigner } from './lib/signed-urls';
import { NotConnectedSocialVerification } from './providers/social';
import { uaePassFromConfig } from './providers/uaepass';
import { ClaudeAssistantModel, NotConfiguredAssistantModel } from './providers/assistant-model';
import { ClaudeBriefReader, NotConfiguredBriefReader } from './providers/brief-reader';
import { ClaudeContentAdvisor, HunspellSpellChecker, NotConfiguredAdvisor } from './providers/content-review';
import { AppError, forbidden, unauthorized } from './lib/errors';
import type { AppContext, AuthUser } from './context';
import { reportError } from './lib/error-report';
import { registerRoutes } from './routes';
import { startJobs } from './jobs';

declare module 'fastify' {
  interface FastifyRequest {
    user: AuthUser | null;
  }
  interface FastifyInstance {
    ctx: AppContext;
  }
}

export function parse<T>(schema: ZodType<T>, data: unknown): T {
  return schema.parse(data ?? {});
}

export function requireUser(req: FastifyRequest): AuthUser {
  if (!req.user) throw unauthorized();
  if (req.user.status === 'suspended' || req.user.status === 'deleted') {
    throw new AppError(403, 'ACCOUNT_SUSPENDED', 'This account is suspended. Contact support for help.');
  }
  return req.user;
}

export function requireRole(req: FastifyRequest, ...roles: AuthUser['role'][]): AuthUser {
  const user = requireUser(req);
  if (!roles.includes(user.role)) throw forbidden();
  return user;
}

/** Staff guard: role admin/support, MFA-completed session, and the specific permission. */
export function requireStaff(req: FastifyRequest, permission: AdminPermission): AuthUser {
  const user = requireUser(req);
  if (user.role !== 'admin' && user.role !== 'support') throw forbidden();
  if (req.server.ctx.cfg.ADMIN_MFA_REQUIRED && !user.mfa) {
    throw new AppError(403, 'MFA_REQUIRED', 'Multi-factor authentication is required for admin access');
  }
  if (!hasPermission(user.role, user.permissions, permission)) {
    throw new AppError(403, 'PERMISSION_DENIED', `This action requires the "${permission}" permission`);
  }
  return user;
}

export function buildContext(cfg: Config, log: AppContext['log']): AppContext {
  const db = new Database(cfg.DATABASE_URL);
  const payments =
    cfg.PAYMENT_PROVIDER === 'mock'
      ? new MockPaymentProvider(db.sql, cfg.MOCK_PAYMENT_WEBHOOK_SECRET!, cfg.PUBLIC_API_URL)
      : new UnavailablePaymentProvider();
  return {
    cfg,
    db,
    tokens: new TokenService(cfg.JWT_SECRET, cfg.ACCESS_TOKEN_TTL_SECONDS),
    // ID documents are encrypted before they are stored.
    storage: new EncryptedStorage(new LocalDiskStorage(cfg.STORAGE_DIR), fileKeyFor(cfg), (k) => k.startsWith('verification_document/')),
    payments,
    email: new SuppressionGuard(
      cfg.EMAIL_DRIVER === 'resend' ? new ResendEmailProvider(db.sql, { apiKey: cfg.RESEND_API_KEY!, from: cfg.EMAIL_FROM!, env: cfg.NODE_ENV, replyTo: cfg.EMAIL_REPLY_TO }) : new LogEmailProvider(db.sql, log.info, cfg.NODE_ENV),
      db.sql,
    ),
    phone:
      cfg.PHONE_DRIVER === 'twilio'
        ? new TwilioPhoneProvider(db.sql, { accountSid: cfg.TWILIO_ACCOUNT_SID!, authToken: cfg.TWILIO_AUTH_TOKEN!, smsFrom: cfg.TWILIO_SMS_FROM, whatsappFrom: cfg.TWILIO_WHATSAPP_FROM, whatsappContentSid: cfg.TWILIO_WHATSAPP_CONTENT_SID, env: cfg.NODE_ENV })
        : new LogPhoneProvider(db.sql, log.info, cfg.NODE_ENV),
    licenceCheck: new NoLicenceCheck(),
    identityCheck: new NoIdentityCheck(),
    licenceReader: cfg.ANTHROPIC_API_KEY ? new ClaudeLicenceReader(cfg.ANTHROPIC_API_KEY) : null,
    didit: cfg.DIDIT_API_KEY ? new DiditClient({ apiKey: cfg.DIDIT_API_KEY, workflowId: cfg.DIDIT_WORKFLOW_ID!, webhookSecret: cfg.DIDIT_WEBHOOK_SECRET!, previousWebhookSecret: cfg.DIDIT_WEBHOOK_SECRET_PREVIOUS }) : null,
    push: cfg.PUSH_DRIVER === 'expo' ? new ExpoPushProvider() : new LogPushProvider(log.info),
    signer: new UrlSigner(cfg.STORAGE_SIGNING_SECRET, cfg.PUBLIC_API_URL),
    spell: new HunspellSpellChecker(),
    assistantModel: cfg.ANTHROPIC_API_KEY ? new ClaudeAssistantModel(cfg.ANTHROPIC_API_KEY) : new NotConfiguredAssistantModel(),
    briefReader: cfg.ANTHROPIC_API_KEY ? new ClaudeBriefReader(cfg.ANTHROPIC_API_KEY) : new NotConfiguredBriefReader(),
    contentAdvisor: cfg.ANTHROPIC_API_KEY ? new ClaudeContentAdvisor(cfg.ANTHROPIC_API_KEY) : new NotConfiguredAdvisor(),
    socialVerification: new NotConnectedSocialVerification(),
    uaePass: uaePassFromConfig(cfg),
    log,
  };
}

export async function buildApp(opts: { cfg?: Config; ctx?: AppContext } = {}): Promise<FastifyInstance> {
  const cfg = opts.cfg ?? loadConfig();
  const app = Fastify({
    logger: cfg.NODE_ENV === 'test' ? false : { level: cfg.LOG_LEVEL ?? (cfg.NODE_ENV === 'production' ? 'info' : 'debug'), redact: ['req.headers.authorization'],
      // Query strings can carry signed file links and one-time codes, so they are never logged.
      serializers: { req: (req: { method: string; url: string; ip?: string }) => ({ method: req.method, url: req.url.split('?')[0], remoteAddress: req.ip }) },
    },
    bodyLimit: 1024 * 1024,
    // Every request gets an unguessable id made here. A client-supplied id is never trusted, so nobody can forge
    // or inject a value into the logs. The id is returned as `x-request-id` so support can find the exact request.
    genReqId: () => randomUUID(),
    requestIdHeader: false,
    // A client may not hold a request open forever (slow or many-chunk bodies, CVE-2026-135218 class).
    requestTimeout: cfg.REQUEST_TIMEOUT_MS,
    connectionTimeout: cfg.REQUEST_TIMEOUT_MS,
    // Trust the nearest N proxy hops (same meaning as a numeric trustProxy; the function form type-checks on every Fastify 5 release).
    trustProxy: cfg.TRUST_PROXY > 0 ? (_address: string, hop: number) => hop < cfg.TRUST_PROXY : false,
  });
  const ctx = opts.ctx ?? buildContext(cfg, {
    info: (m) => app.log.info(m),
    warn: (m) => app.log.warn(m),
    error: (m) => app.log.error(m),
  });
  app.decorate('ctx', ctx);
  app.decorateRequest('user', null);

  // This server only returns JSON and files, never pages, so the strictest policy applies.
  await app.register(helmet, {
    contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"], baseUri: ["'none'"], formAction: ["'none'"] } },
    referrerPolicy: { policy: 'no-referrer' },
    crossOriginResourcePolicy: { policy: 'same-site' },
  });
  // Responses can hold private data. Unless a route sets its own caching, shared caches must not keep them.
  app.addHook('onSend', async (_req, reply) => {
    if (!reply.hasHeader('cache-control')) reply.header('cache-control', 'no-store');
  });
  app.addHook('onSend', async (req, reply) => {
    reply.header('x-request-id', String(req.id));
    // An API has no use for any browser feature, so all of them are switched off.
    reply.header('permissions-policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()');
  });
  await app.register(cors, {
    origin: cfg.CORS_ORIGINS.split(',').map((s) => s.trim()),
    credentials: false,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
  });
  // Counters are kept per signed-in user (id from a verified token), and per IP for everyone else.
  // Many phones share one carrier IP, so keying signed-in traffic by IP would let one noisy user block
  // the rest. Sign-up, sign-in, reset and code routes are called without a verified user, so they stay
  // per IP and a new account cannot be used to dodge their limits.
  await app.register(rateLimit, {
    max: cfg.RATE_LIMIT_MAX,
    timeWindow: '1 minute',
    keyGenerator: (req) => (req.user ? `u:${req.user.id}` : req.ip),
  });

  app.addHook('onRequest', async (req) => {
    const header = req.headers.authorization;
    if (!header?.startsWith('Bearer ')) return;
    try {
      const claims = await ctx.tokens.verifyAccess(header.slice(7));
      const row = await ctx.db.sql.maybe<{
        id: string; email: string; full_name: string; role: AuthUser['role']; status: AuthUser['status']; permissions: string[]; email_verified_at: Date | null; token_version: number; business_id: string | null; creator_id: string | null;
      }>(
        `SELECT u.id, u.email, u.full_name, u.role, u.status, u.permissions, u.email_verified_at, u.token_version,
                (SELECT id FROM business_profiles WHERE owner_user_id=u.id) AS business_id,
                (SELECT id FROM creator_profiles WHERE user_id=u.id) AS creator_id
           FROM users u WHERE u.id=$1`,
        [claims.sub],
      );
      // Signed out, password changed or suspended since this token was issued: it no longer counts.
      if (!row || row.token_version !== (claims.ver ?? 0)) return;
      req.user = {
        id: row.id,
        email: row.email,
        fullName: row.full_name,
        role: row.role,
        status: row.status,
        permissions: row.permissions,
        emailVerified: !!row.email_verified_at,
        mfa: claims.mfa,
        businessId: row.business_id,
        creatorId: row.creator_id,
      };
    } catch {
      throw new AppError(401, 'SESSION_EXPIRED', 'Your session has expired. Please sign in again.');
    }
  });

  app.setErrorHandler((err, req, reply) => {
    if (err instanceof ZodError) {
      const fields: Record<string, string> = {};
      for (const issue of err.issues) {
        const key = issue.path.join('.') || '_';
        fields[key] ??= issue.message;
      }
      return reply.status(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Some fields need attention', fields } });
    }
    if (err instanceof AppError) {
      return reply.status(err.status).send({ error: { code: err.code, message: err.message, fields: err.fields, ...(err.details ?? {}) } });
    }
    if (err instanceof DealTransitionError) {
      return reply.status(409).send({ error: { code: err.code, message: err.message } });
    }
    if (err instanceof OfferRuleError) {
      return reply.status(409).send({ error: { code: err.code, message: err.message } });
    }
    const e = err as { statusCode?: number; code?: string; message: string };
    if (e.statusCode === 429) {
      return reply.status(429).send({ error: { code: 'RATE_LIMITED', message: 'Too many requests. Please wait a moment and try again.' } });
    }
    if (e.code === '23505') {
      return reply.status(409).send({ error: { code: 'CONFLICT', message: 'This action conflicts with an existing record' } });
    }
    if (e.statusCode && e.statusCode >= 400 && e.statusCode < 500) {
      return reply.status(e.statusCode).send({ error: { code: e.code ?? 'BAD_REQUEST', message: e.message } });
    }
    req.log.error(err);
    if (cfg.NODE_ENV === 'test') console.error(err);
    reportError(cfg, req.log, { source: 'api', name: (err as Error).name, message: e.message, stack: (err as Error).stack, where: `${req.method} ${req.routeOptions?.url ?? 'unknown'}`, requestId: String(req.id) });
    return reply.status(500).send({ error: { code: 'INTERNAL', message: 'Something went wrong on our side. Please try again.', requestId: String(req.id) } });
  });

  app.setNotFoundHandler((_req, reply) => reply.status(404).send({ error: { code: 'NOT_FOUND', message: 'Not found' } }));

  await registerRoutes(app);

  if (cfg.RUN_JOBS && cfg.NODE_ENV !== 'test') {
    const stop = startJobs(ctx);
    app.addHook('onClose', async () => stop());
  }
  app.addHook('onClose', async () => {
    if (!opts.ctx) await ctx.db.close();
  });
  return app;
}
