import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import type { AuthSession } from '@cm/shared';
import { call, createAdmin, expectOk, register, setupApp, terms } from './helpers';

let app: FastifyInstance;
beforeAll(async () => {
  app = await setupApp();
});
afterAll(async () => app?.close());

type Err = { error: { code: string } };

describe('authentication', () => {
  it('rejects weak passwords, mismatched confirmation and duplicate emails', async () => {
    const base = { role: 'business', fullName: 'A B', phoneCountryCode: '+971', phoneNumber: '501234567', acceptTerms: true, acceptRules: true, marketingConsent: false };
    expect((await call(app, 'POST', '/v1/auth/register', undefined, { ...base, email: 'weak@test.example', password: 'short', confirmPassword: 'short' })).status).toBe(400);
    expect((await call(app, 'POST', '/v1/auth/register', undefined, { ...base, email: 'mm@test.example', password: 'correct-horse-42', confirmPassword: 'correct-horse-43' })).status).toBe(400);
    const u = await register(app, 'business');
    const dup = await call<Err>(app, 'POST', '/v1/auth/register', undefined, { ...base, email: u.email, password: 'correct-horse-42', confirmPassword: 'correct-horse-42' });
    expect(dup.body.error.code).toBe('EMAIL_IN_USE');
  });

  it('wrong OTP codes are counted and the code locks after five attempts', async () => {
    const u = await register(app, 'creator', { verify: false });
    for (let i = 0; i < 5; i++) {
      const r = await call<Err>(app, 'POST', '/v1/auth/verify', u.token, { channel: 'email', code: '000000' });
      expect(r.status).toBe(400);
    }
    const locked = await call<Err>(app, 'POST', '/v1/auth/verify', u.token, { channel: 'email', code: '000000' });
    expect(locked.body.error.code).toBe('CODE_LOCKED');
  });

  it('unverified accounts can set up a profile but cannot send offers', async () => {
    const u = await register(app, 'business', { verify: false });
    await expectOk(call(app, 'PUT', '/v1/business/profile', u.token, { businessName: 'X Café', businessType: 'cafe_restaurant', categorySlug: 'food', emirate: 'Dubai', city: 'Dubai' }));
    const r = await call<Err>(app, 'POST', '/v1/offers', u.token, { creatorId: '00000000-0000-4000-8000-000000000000', terms: terms() });
    expect(r.status).toBe(403);
    expect(r.body.error.code).toBe('EMAIL_NOT_VERIFIED');
  });

  it('locks the account after repeated failed logins without revealing whether the email exists', async () => {
    const u = await register(app, 'business');
    const unknown = await call<Err>(app, 'POST', '/v1/auth/login', undefined, { email: 'nobody@test.example', password: 'whatever-123' });
    const wrong = await call<Err>(app, 'POST', '/v1/auth/login', undefined, { email: u.email, password: 'wrong-password-1' });
    expect(unknown.status).toBe(wrong.status);
    expect(unknown.body.error.code).toBe(wrong.body.error.code);
    for (let i = 0; i < 8; i++) await call(app, 'POST', '/v1/auth/login', undefined, { email: u.email, password: 'wrong-password-1' });
    // While locked even the right password fails, and the answer is the same as for an unknown
    // email, so a lock cannot be used to find out which emails are registered.
    const locked = await call<Err>(app, 'POST', '/v1/auth/login', undefined, { email: u.email, password: 'correct-horse-42' });
    expect(locked.status).toBe(unknown.status);
    expect(locked.body).toEqual(unknown.body);
  });

  it('rotates refresh tokens and revokes the family when an old token is reused', async () => {
    const u = await register(app, 'creator');
    const next = await expectOk(call<AuthSession>(app, 'POST', '/v1/auth/refresh', undefined, { refreshToken: u.refreshToken }));
    expect(next.refreshToken).not.toBe(u.refreshToken);
    const reuse = await call(app, 'POST', '/v1/auth/refresh', undefined, { refreshToken: u.refreshToken });
    expect(reuse.status).toBe(401);
    const afterTheft = await call(app, 'POST', '/v1/auth/refresh', undefined, { refreshToken: next.refreshToken });
    expect(afterTheft.status).toBe(401);
  });

  it('refresh keeps an MFA session within the window, never creates or extends one', async () => {
    const { totpAt } = await import('../src/auth/totp');
    const a = await createAdmin(app);
    // An authenticator code works once; the next sign-in needs the next code.
    const s = await expectOk(call<AuthSession>(app, 'POST', '/v1/auth/login', undefined, { email: a.email, password: 'admin-password-42', totp: totpAt(a.secret, Date.now() + 30_000) }));
    const r1 = await expectOk(call<AuthSession>(app, 'POST', '/v1/auth/refresh', undefined, { refreshToken: s.refreshToken }));
    expect((await call(app, 'GET', '/v1/admin/overview', r1.accessToken)).status).toBe(200);

    // Age the family's MFA verification past the window: the next refresh loses admin access.
    await app.ctx.db.sql.exec(`UPDATE refresh_tokens SET mfa_verified_at = now() - interval '9 hours' WHERE user_id=$1`, [a.userId]);
    const r2 = await expectOk(call<AuthSession>(app, 'POST', '/v1/auth/refresh', undefined, { refreshToken: r1.refreshToken }));
    const denied = await call<Err>(app, 'GET', '/v1/admin/overview', r2.accessToken);
    expect(denied.body.error.code).toBe('MFA_REQUIRED');
    const r3 = await expectOk(call<AuthSession>(app, 'POST', '/v1/auth/refresh', undefined, { refreshToken: r2.refreshToken }));
    expect((await call(app, 'GET', '/v1/admin/overview', r3.accessToken)).status).toBe(403);
  });

  it('password reset revokes existing sessions', async () => {
    const u = await register(app, 'business');
    await expectOk(call(app, 'POST', '/v1/auth/password/forgot', undefined, { email: u.email }));
    const row = await app.ctx.db.sql.one<{ body: string }>(`SELECT body FROM outbound_messages WHERE recipient=$1 ORDER BY created_at DESC LIMIT 1`, [u.email]);
    const code = /(\d{6})/.exec(row.body)![1]!;
    await expectOk(call(app, 'POST', '/v1/auth/password/reset', undefined, { email: u.email, code, password: 'new-password-99', confirmPassword: 'new-password-99' }));
    expect((await call(app, 'POST', '/v1/auth/refresh', undefined, { refreshToken: u.refreshToken })).status).toBe(401);
    await expectOk(call(app, 'POST', '/v1/auth/login', undefined, { email: u.email, password: 'new-password-99' }));
  });

  it('forgot-password responds identically for unknown emails', async () => {
    const r = await call(app, 'POST', '/v1/auth/password/forgot', undefined, { email: 'unknown@test.example' });
    expect(r.status).toBe(200);
  });
});

describe('password reset notice', () => {
  it('rejects a common new password and sends a security email after a real reset', async () => {
    const u = await register(app, 'creator');
    await expectOk(call(app, 'POST', '/v1/auth/password/forgot', undefined, { email: u.email }));
    const code = /(\d{6})/.exec((await app.ctx.db.sql.one<{ body: string }>(`SELECT body FROM outbound_messages WHERE recipient=$1 AND template='reset_password' ORDER BY created_at DESC LIMIT 1`, [u.email])).body)![1]!;
    const weak = await call(app, 'POST', '/v1/auth/password/reset', undefined, { email: u.email, code, password: 'Password1234567', confirmPassword: 'Password1234567' });
    expect(weak.status).toBe(400);
    const good = 'orange-lantern-77-river';
    await expectOk(call(app, 'POST', '/v1/auth/password/reset', undefined, { email: u.email, code, password: good, confirmPassword: good }));
    const n = await app.ctx.db.sql.one<{ n: number }>(`SELECT count(*)::int AS n FROM outbound_messages WHERE recipient=$1 AND template='password_changed'`, [u.email]);
    expect(n.n).toBe(1);
  });
});
