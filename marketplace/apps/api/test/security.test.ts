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
    PAYMENT_PROVIDER: 'none',
  };
  it('starts with real settings', () => {
    expect(loadConfig(good).NODE_ENV).toBe('production');
  });
  it.each([
    ['placeholder secret', { JWT_SECRET: 'change-me-to-at-least-32-random-characters' }, /placeholder/],
    ['short storage secret', { STORAGE_SIGNING_SECRET: 'short-secret-16ch' }, /at least 32/],
    ['default analytics secret', { ANALYTICS_HASH_SECRET: undefined }, /ANALYTICS_HASH_SECRET/],
    ['reused secret', { STORAGE_SIGNING_SECRET: good.JWT_SECRET }, /different/],
    ['missing database', { DATABASE_URL: undefined }, /DATABASE_URL/],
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
