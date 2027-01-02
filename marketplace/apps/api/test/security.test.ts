import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import type { AuthSession } from '@cm/shared';
import { loadConfig } from '../src/config';
import { buildApp } from '../src/server';
import { totpAt } from '../src/auth/totp';
import { agreedDeal, call, createAdmin, createBusiness, createCreator, expectOk, register, setupApp, upload } from './helpers';

type Err = { error: { code: string; message: string } };

let app: FastifyInstance;
let admin: Awaited<ReturnType<typeof createAdmin>>;

beforeAll(async () => {
  app = await setupApp();
  admin = await createAdmin(app, ['content.review']);
});
afterAll(async () => {
  await app.close();
});

describe('sign-in hardening', () => {
  it('counts wrong authenticator codes towards the lockout and refuses a code that was already used', async () => {
    const a = await createAdmin(app);
    const login = (totp: string) => call<Err & AuthSession>(app, 'POST', '/v1/auth/login', undefined, { email: a.email, password: 'admin-password-42', totp });

    // createAdmin already signed in with the current code: using it again is refused.
    const replay = await login(totpAt(a.secret));
    expect(replay.status).toBe(401);
    expect(replay.body.error.code).toBe('MFA_CODE_INVALID');

    for (let i = 0; i < 7; i++) expect((await login('000000')).status).toBe(401);
    // Eight failures in a row: the account is now paused, even for the correct next code.
    const afterLock = await login(totpAt(a.secret, Date.now() + 30_000));
    expect(afterLock.status).toBe(401);
    expect(afterLock.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  it('caps how many reset codes one account can be sent in a day', async () => {
    const u = await register(app, 'creator');
    const codes = () => app.ctx.db.sql.one<{ n: number }>(`SELECT count(*)::int AS n FROM verification_codes WHERE user_id=$1 AND purpose='reset_password'`, [u.userId]);
    for (let i = 0; i < 8; i++) {
      // Same answer every time, whether or not a code was sent.
      expect((await call(app, 'POST', '/v1/auth/password/forgot', undefined, { email: u.email })).status).toBe(200);
      // Step past the 60-second resend wait.
      await app.ctx.db.sql.exec(`UPDATE verification_codes SET created_at = created_at - interval '2 minutes' WHERE user_id=$1`, [u.userId]);
    }
    expect((await codes()).n).toBe(5);
  });

  it('ignores X-Forwarded-For unless a proxy is configured, so rate limits cannot be dodged', async () => {
    const res = await app.inject({ method: 'GET', url: '/v1/auth/uaepass/config', headers: { 'x-forwarded-for': '203.0.113.9' } });
    expect(res.statusCode).toBe(200);
    let seen = '';
    const probe = await buildApp({ cfg: loadConfig(), ctx: app.ctx });
    probe.get('/ip', async (req) => ((seen = req.ip), { ok: true }));
    await probe.inject({ method: 'GET', url: '/ip', headers: { 'x-forwarded-for': '203.0.113.9' } });
    expect(seen).not.toBe('203.0.113.9');
  });
});

describe('sessions and stored secrets', () => {
  it('signing out and resetting the password end the access token at once', async () => {
    const u = await register(app, 'creator');
    expect((await call(app, 'GET', '/v1/me', u.token)).status).toBe(200);
    await expectOk(call(app, 'POST', '/v1/auth/logout', undefined, { refreshToken: u.refreshToken }));
    expect((await call(app, 'GET', '/v1/me', u.token)).status).toBe(401);

    const again = await expectOk(call<AuthSession>(app, 'POST', '/v1/auth/login', undefined, { email: u.email, password: 'correct-horse-42' }));
    await expectOk(call(app, 'POST', '/v1/auth/password/forgot', undefined, { email: u.email }));
    const mail = await app.ctx.db.sql.one<{ body: string }>(`SELECT body FROM outbound_messages WHERE recipient=$1 ORDER BY created_at DESC LIMIT 1`, [u.email]);
    const code = /(\d{6})/.exec(mail.body)![1]!;
    await expectOk(call(app, 'POST', '/v1/auth/password/reset', undefined, { email: u.email, code, password: 'new-password-99', confirmPassword: 'new-password-99' }));
    expect((await call(app, 'GET', '/v1/me', again.accessToken)).status).toBe(401);
  });

  it('stores authenticator keys encrypted and one-time codes as keyed hashes', async () => {
    const a = await createAdmin(app);
    const row = await app.ctx.db.sql.one<{ mfa_secret: string }>(`SELECT mfa_secret FROM users WHERE id=$1`, [a.userId]);
    expect(row.mfa_secret.startsWith('enc:v1:')).toBe(true);
    expect(row.mfa_secret).not.toContain(a.secret);

    const u = await register(app, 'business', { verify: false });
    await app.ctx.db.sql.exec(`UPDATE verification_codes SET created_at = created_at - interval '2 minutes' WHERE user_id=$1`, [u.userId]);
    await expectOk(call(app, 'POST', '/v1/auth/verify/resend', u.token));
    const mail = await app.ctx.db.sql.one<{ body: string }>(`SELECT body FROM outbound_messages WHERE recipient=$1 ORDER BY created_at DESC LIMIT 1`, [u.email]);
    const code = /(\d{6})/.exec(mail.body)![1]!;
    const stored = await app.ctx.db.sql.one<{ code_hash: string }>(`SELECT code_hash FROM verification_codes WHERE user_id=$1 ORDER BY created_at DESC LIMIT 1`, [u.userId]);
    const { createHash } = await import('node:crypto');
    // A plain hash of the code is not what is stored, so the database alone cannot be searched for it.
    expect(stored.code_hash).not.toBe(createHash('sha256').update(`${u.userId}:verify_email:${code}`).digest('hex'));
    expect((await call(app, 'POST', '/v1/auth/verify', u.token, { channel: 'email', code })).status).toBe(200);
  });

  it('limits how much one account can upload in a day and lets a device drop its push token', async () => {
    const u = await register(app, 'creator');
    await app.ctx.db.sql.exec(
      `INSERT INTO uploads (id, owner_user_id, purpose, storage_key, file_name, mime_type, declared_size_bytes, is_public)
       VALUES (gen_random_uuid(), $1, 'content', 'content/quota-test', 'big.mp4', 'video/mp4', $2, false)`,
      [u.userId, 3 * 1024 * 1024 * 1024],
    );
    const r = await call<Err>(app, 'POST', '/v1/uploads', u.token, { purpose: 'avatar', fileName: 'a.png', mimeType: 'image/png', sizeBytes: 1000 });
    expect(r.status).toBe(429);
    expect(r.body.error.code).toBe('UPLOAD_QUOTA');

    const token = 'ExponentPushToken[security-test-token]';
    await expectOk(call(app, 'POST', '/v1/me/push-tokens', u.token, { token, platform: 'ios' }));
    const other = await register(app, 'creator');
    await expectOk(call(app, 'DELETE', '/v1/me/push-tokens', other.token, { token }));
    const count = () => app.ctx.db.sql.one<{ n: number }>(`SELECT count(*)::int AS n FROM push_tokens WHERE token=$1`, [token]);
    expect((await count()).n).toBe(1); // someone else cannot remove it
    await expectOk(call(app, 'POST', '/v1/auth/logout', undefined, { refreshToken: u.refreshToken, pushToken: token }));
    expect((await count()).n).toBe(0);
  });
});

describe('staff access', () => {
  it('a staff token without a current authenticator sign-in cannot read deals or chats', async () => {
    const business = await createBusiness(app);
    const creator = await createCreator(app, admin);
    const deal = await agreedDeal(app, business, creator);
    const noMfa = await app.ctx.tokens.signAccess({ sub: admin.userId, role: 'admin', mfa: false });
    expect((await call(app, 'GET', `/v1/deals/${deal.id}`, noMfa.token)).status).toBe(404);
    const conv = await app.ctx.db.sql.one<{ id: string }>(`SELECT id FROM conversations WHERE deal_id=$1 OR (business_id=$2 AND creator_id=$3) LIMIT 1`, [deal.id, business.businessId, creator.creatorId]);
    expect((await call(app, 'GET', `/v1/conversations/${conv.id}/messages`, noMfa.token)).status).toBe(404);
  });

  it('the evidence link route never opens identity or permit documents', async () => {
    const creator = await register(app, 'creator');
    const idDoc = await upload(app, creator.token, 'verification_document', { mime: 'image/png' });
    const r = await call(app, 'POST', `/v1/admin/evidence/${idDoc.uploadId}/url`, admin.token);
    expect(r.status).toBe(404);
  });
});

describe('reports and links', () => {
  it('only a member of the conversation can report one of its messages', async () => {
    const business = await createBusiness(app);
    const creator = await createCreator(app, admin);
    const deal = await agreedDeal(app, business, creator);
    const conv = await app.ctx.db.sql.one<{ id: string }>(`SELECT id FROM conversations WHERE business_id=$1 AND creator_id=$2 LIMIT 1`, [business.businessId, creator.creatorId]);
    await expectOk(call(app, 'POST', `/v1/conversations/${conv.id}/messages`, business.token, { body: 'See you on Friday for the shoot.' }));
    const msg = await app.ctx.db.sql.one<{ id: string }>(`SELECT id FROM messages WHERE conversation_id=$1 AND sender_role='business' ORDER BY created_at DESC LIMIT 1`, [conv.id]);
    const stranger = await register(app, 'creator');
    const body = { targetType: 'message', targetId: msg.id, reason: 'This message is abusive and should be reviewed.' };
    expect((await call(app, 'POST', '/v1/reports', stranger.token, body)).status).toBe(404);
    const row = () => app.ctx.db.sql.one<{ reported_at: Date | null }>(`SELECT reported_at FROM messages WHERE id=$1`, [msg.id]);
    expect((await row()).reported_at).toBeNull();
    expect((await call(app, 'POST', '/v1/reports', creator.token, body)).status).toBe(201);
    expect((await row()).reported_at).not.toBeNull();
    expect(deal.id).toBeTruthy();
  });

  it('refuses links that are not https web addresses', async () => {
    const business = await register(app, 'business');
    const profile = { businessName: 'Link Test', businessType: 'cafe_restaurant', categorySlug: 'food', emirate: 'Dubai', city: 'Dubai' };
    for (const website of ['javascript:alert(1)', 'intent://evil#Intent;end', 'http://plain.example.com']) {
      expect((await call(app, 'PUT', '/v1/business/profile', business.token, { ...profile, websiteUrl: website })).status).toBe(400);
    }
    expect((await call(app, 'PUT', '/v1/business/profile', business.token, { ...profile, websiteUrl: 'https://example.com' })).status).toBe(200);
  });
});

describe('production start-up checks', () => {
  const good = {
    NODE_ENV: 'production',
    PUBLIC_API_URL: 'https://api.example-marketplace.ae',
    CORS_ORIGINS: 'https://admin.example-marketplace.ae',
    DATABASE_URL: 'postgres://app:Zx9-long-random@db.internal:5432/app?sslmode=require',
    JWT_SECRET: 'a'.repeat(31) + 'b'.repeat(33),
    STORAGE_SIGNING_SECRET: 'c'.repeat(31) + 'd'.repeat(33),
    ANALYTICS_HASH_SECRET: 'e'.repeat(31) + 'f'.repeat(33),
    DATA_ENCRYPTION_KEY: 'g'.repeat(31) + 'h'.repeat(33),
    PAYMENT_PROVIDER: 'none',
    EMAIL_DRIVER: 'resend',
    RESEND_API_KEY: 'test-key-not-real',
    EMAIL_FROM: 'Zinfluence <no-reply@example.com>',
    RESEND_WEBHOOK_SECRET: 'whsec_' + 'k'.repeat(30),
    PASSWORD_BREACH_CHECK: 'true',
  };
  it('starts with real settings', () => {
    expect(loadConfig(good).NODE_ENV).toBe('production');
  });
  it('starts during a webhook secret rotation', () => {
    expect(loadConfig({ ...good, RESEND_WEBHOOK_SECRET_PREVIOUS: 'whsec_' + 'm'.repeat(30) } as NodeJS.ProcessEnv).RESEND_WEBHOOK_SECRET_PREVIOUS).toBeDefined();
  });
  it.each([
    ['placeholder secret', { JWT_SECRET: 'change-me-to-at-least-32-random-characters' }, /placeholder/],
    ['short storage secret', { STORAGE_SIGNING_SECRET: 'short-secret-16ch' }, /at least 32/],
    ['default analytics secret', { ANALYTICS_HASH_SECRET: undefined }, /ANALYTICS_HASH_SECRET/],
    ['reused secret', { STORAGE_SIGNING_SECRET: good.JWT_SECRET }, /different/],
    ['missing encryption key', { DATA_ENCRYPTION_KEY: undefined }, /DATA_ENCRYPTION_KEY/],
    ['missing database', { DATABASE_URL: undefined }, /DATABASE_URL/],
    ['no email webhook secret', { RESEND_WEBHOOK_SECRET: undefined }, /RESEND_WEBHOOK_SECRET/],
    ['previous email secret equal to the current one', { RESEND_WEBHOOK_SECRET_PREVIOUS: 'whsec_' + 'k'.repeat(30) }, /must differ/],
    ['previous email secret without a current one', { RESEND_WEBHOOK_SECRET: undefined, RESEND_WEBHOOK_SECRET_PREVIOUS: 'whsec_' + 'm'.repeat(30) }, /RESEND_WEBHOOK_SECRET/],
    ['no breached password check', { PASSWORD_BREACH_CHECK: 'false' }, /PASSWORD_BREACH_CHECK/],
    ['development database password', { DATABASE_URL: 'postgres://cm:cm@db:5432/x' }, /development password/],
    ['plain http API', { PUBLIC_API_URL: 'http://api.example-marketplace.ae' }, /https/],
    ['plain http console origin', { CORS_ORIGINS: 'http://localhost:3000' }, /https/],
    ['sandbox payments', { PAYMENT_PROVIDER: 'mock', MOCK_PAYMENT_WEBHOOK_SECRET: 'x'.repeat(32) }, /never be enabled in production/],
    ['staff sign-in without authenticator', { ADMIN_MFA_REQUIRED: 'false' }, /ADMIN_MFA_REQUIRED/],
  ])('refuses to start with a %s', (_name, over, message) => {
    expect(() => loadConfig({ ...good, ...over } as NodeJS.ProcessEnv)).toThrow(message);
  });
  it('refuses a public address that is not marked as production', () => {
    expect(() => loadConfig({ ...good, NODE_ENV: 'development' } as NodeJS.ProcessEnv)).toThrow(/NODE_ENV/);
  });
});

describe('response headers', () => {
  it('sends a strict policy and does not let shared caches keep responses', async () => {
    const res = await app.inject({ method: 'GET', url: '/v1/config' });
    expect(res.headers['content-security-policy']).toContain("default-src 'none'");
    expect(res.headers['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['referrer-policy']).toBe('no-referrer');
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['permissions-policy']).toContain('camera=()');
  });
  it('gives every response its own server-made request id and ignores one sent by the client', async () => {
    const a = await app.inject({ method: 'GET', url: '/v1/config', headers: { 'x-request-id': 'forged\nid' } });
    const b = await app.inject({ method: 'GET', url: '/v1/config' });
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
    expect(String(a.headers['x-request-id'])).toMatch(uuid);
    expect(String(b.headers['x-request-id'])).toMatch(uuid);
    expect(a.headers['x-request-id']).not.toBe(b.headers['x-request-id']);
    expect(a.headers['x-request-id']).not.toContain('forged');
  });
  it('gives a reference for an internal error without leaking the cause', async () => {
    const sql = app.ctx.db.sql;
    const original = sql.many.bind(sql);
    sql.many = (async () => { throw new Error('relation "secret_table" exploded'); }) as typeof sql.many;
    let res;
    try { res = await app.inject({ method: 'GET', url: '/v1/legal-documents' }); } finally { sql.many = original; }
    expect(res.statusCode).toBe(500);
    const body = res.json() as { error: { code: string; message: string; requestId: string } };
    expect(body.error.code).toBe('INTERNAL');
    expect(body.error.requestId).toBe(res.headers['x-request-id']);
    expect(res.body).not.toContain('secret_table');
  });
  it('puts the request id on error responses too', async () => {
    const res = await app.inject({ method: 'GET', url: '/v1/does-not-exist' });
    expect(res.statusCode).toBe(404);
    expect(res.headers['x-request-id']).toBeTruthy();
  });
});
