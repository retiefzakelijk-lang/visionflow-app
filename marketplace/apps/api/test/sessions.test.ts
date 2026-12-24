import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import type { AuthSession, SessionDTO } from '@cm/shared';
import { call, expectOk, register, setupApp } from './helpers';

let app: FastifyInstance;
beforeAll(async () => {
  app = await setupApp();
});
afterAll(async () => app?.close());

type Err = { error: { code: string } };
const PW = 'correct-horse-42';

async function secondDevice(email: string): Promise<AuthSession> {
  return expectOk(call<AuthSession>(app, 'POST', '/v1/auth/login', undefined, { email, password: PW }));
}

describe('active sessions', () => {
  it('lists this device and another, marking which is current', async () => {
    const u = await register(app, 'creator');
    await secondDevice(u.email);
    const list = await expectOk(call<SessionDTO[]>(app, 'POST', '/v1/me/sessions/list', u.token, { refreshToken: u.refreshToken }));
    expect(list).toHaveLength(2);
    expect(list.filter((s) => s.current)).toHaveLength(1);
    expect(JSON.stringify(list)).not.toContain(u.refreshToken);
  });

  it('requires sign-in and never shows another account\'s sessions', async () => {
    const a = await register(app, 'creator');
    const b = await register(app, 'business');
    expect((await call(app, 'POST', '/v1/me/sessions/list', undefined, {})).status).toBe(401);
    const list = await expectOk(call<SessionDTO[]>(app, 'POST', '/v1/me/sessions/list', b.token, {}));
    expect(list).toHaveLength(1);
    // Negative: B cannot sign out A's device, and gets "not found" so ids are not confirmed.
    const aList = await expectOk(call<SessionDTO[]>(app, 'POST', '/v1/me/sessions/list', a.token, {}));
    const r = await call<Err>(app, 'DELETE', `/v1/me/sessions/${aList[0]!.id}`, b.token);
    expect(r.status).toBe(404);
    expect((await call(app, 'POST', '/v1/auth/refresh', undefined, { refreshToken: a.refreshToken })).status).toBe(200);
  });

  it('signs one device out so its refresh token stops working', async () => {
    const u = await register(app, 'creator');
    const other = await secondDevice(u.email);
    const list = await expectOk(call<SessionDTO[]>(app, 'POST', '/v1/me/sessions/list', u.token, { refreshToken: u.refreshToken }));
    const target = list.find((s) => !s.current)!;
    expect((await call(app, 'DELETE', `/v1/me/sessions/${target.id}`, u.token)).status).toBe(204);
    expect((await call(app, 'POST', '/v1/auth/refresh', undefined, { refreshToken: other.refreshToken })).status).toBe(401);
    // The account's access tokens were versioned forward, so this device refreshes first.
    const fresh = await expectOk(call<AuthSession>(app, 'POST', '/v1/auth/refresh', undefined, { refreshToken: u.refreshToken }));
    expect((await call(app, 'DELETE', `/v1/me/sessions/${target.id}`, fresh.accessToken)).status).toBe(404);
    expect((await call(app, 'DELETE', '/v1/me/sessions/not-a-uuid', fresh.accessToken)).status).toBe(400);
  });

  it('signs out every other device but keeps this one', async () => {
    const u = await register(app, 'business');
    const d2 = await secondDevice(u.email);
    const d3 = await secondDevice(u.email);
    const out = await expectOk(call<{ revoked: number; session: AuthSession }>(app, 'POST', '/v1/me/sessions/revoke-others', u.token, { refreshToken: u.refreshToken }));
    expect(out.revoked).toBe(2);
    expect((await call(app, 'POST', '/v1/auth/refresh', undefined, { refreshToken: d2.refreshToken })).status).toBe(401);
    expect((await call(app, 'POST', '/v1/auth/refresh', undefined, { refreshToken: d3.refreshToken })).status).toBe(401);
    expect((await call(app, 'GET', '/v1/me', out.session.accessToken)).status).toBe(200);
    expect((await call(app, 'POST', '/v1/auth/refresh', undefined, { refreshToken: out.session.refreshToken })).status).toBe(200);
  });

  it('refuses revoke-others with a token that belongs to someone else', async () => {
    const a = await register(app, 'creator');
    const b = await register(app, 'creator');
    const r = await call<Err>(app, 'POST', '/v1/me/sessions/revoke-others', a.token, { refreshToken: b.refreshToken });
    expect(r.status).toBe(400);
    expect(r.body.error.code).toBe('SESSION_UNKNOWN');
    expect((await call(app, 'POST', '/v1/auth/refresh', undefined, { refreshToken: b.refreshToken })).status).toBe(200);
  });
});

describe('change password while signed in', () => {
  it('changes the password, signs other devices out and keeps this one signed in', async () => {
    const u = await register(app, 'creator');
    const other = await secondDevice(u.email);
    const next = 'new-horse-battery-77';
    const session = await expectOk(
      call<AuthSession>(app, 'POST', '/v1/me/password', u.token, { currentPassword: PW, password: next, confirmPassword: next, refreshToken: u.refreshToken }),
    );
    expect((await call(app, 'GET', '/v1/me', session.accessToken)).status).toBe(200);
    expect((await call(app, 'GET', '/v1/me', u.token)).status).toBe(401);
    expect((await call(app, 'POST', '/v1/auth/refresh', undefined, { refreshToken: other.refreshToken })).status).toBe(401);
    expect((await call(app, 'POST', '/v1/auth/login', undefined, { email: u.email, password: PW })).status).toBe(401);
    expect((await call(app, 'POST', '/v1/auth/login', undefined, { email: u.email, password: next })).status).toBe(200);
  });

  it('rejects a wrong current password, counts it, and locks after repeated guesses', async () => {
    const u = await register(app, 'business');
    const body = { currentPassword: 'not-my-password-1', password: 'new-horse-battery-77', confirmPassword: 'new-horse-battery-77' };
    const r = await call<Err>(app, 'POST', '/v1/me/password', u.token, body);
    expect(r.status).toBe(400);
    expect(r.body.error.code).toBe('CURRENT_PASSWORD_INVALID');
    for (let i = 0; i < 7; i++) await call(app, 'POST', '/v1/me/password', u.token, body);
    const locked = await call<Err>(app, 'POST', '/v1/me/password', u.token, { ...body, currentPassword: PW });
    expect(locked.status).toBe(429);
    // Nothing was altered: the account is paused and the counter reached the limit.
    const row = await app.ctx.db.sql.one<{ failed_login_count: number }>(`SELECT failed_login_count FROM users WHERE id=$1`, [u.userId]);
    expect(row.failed_login_count).toBe(8);
  });

  it('refuses a weak, mismatched or unchanged new password and requires sign-in', async () => {
    const u = await register(app, 'creator');
    const ok = 'new-horse-battery-77';
    expect((await call(app, 'POST', '/v1/me/password', u.token, { currentPassword: PW, password: 'short', confirmPassword: 'short' })).status).toBe(400);
    expect((await call(app, 'POST', '/v1/me/password', u.token, { currentPassword: PW, password: ok, confirmPassword: ok + 'x' })).status).toBe(400);
    expect((await call(app, 'POST', '/v1/me/password', u.token, { currentPassword: PW, password: PW, confirmPassword: PW })).status).toBe(400);
    expect((await call(app, 'POST', '/v1/me/password', undefined, { currentPassword: PW, password: ok, confirmPassword: ok })).status).toBe(401);
    expect((await call(app, 'POST', '/v1/auth/login', undefined, { email: u.email, password: PW })).status).toBe(200);
  });
});

describe('password strength and security email', () => {
  it('rejects common passwords on change, including look-alike variants', async () => {
    const u = await register(app, 'creator');
    for (const weak of ['Password1234567', 'P@ssw0rd2026!!!!', 'qwerty123456789', '123456789012345', 'zinfluence20272027', 'Tulip9-harbour']) {
      const r = await call<unknown>(app, 'POST', '/v1/me/password', u.token, { currentPassword: PW, password: weak, confirmPassword: weak, refreshToken: u.refreshToken });
      expect(r.status, weak).toBe(400);
    }
  });

  it('sends a "password changed" notice that holds no code', async () => {
    const u = await register(app, 'creator');
    const next = 'orange-lantern-77-river';
    await expectOk(call(app, 'POST', '/v1/me/password', u.token, { currentPassword: PW, password: next, confirmPassword: next, refreshToken: u.refreshToken }));
    const row = await app.ctx.db.sql.maybe<{ subject: string; body: string }>(`SELECT subject, body FROM outbound_messages WHERE recipient=$1 AND template='password_changed'`, [u.email]);
    expect(row?.subject).toBe('Your password was changed');
    expect(row?.body).not.toMatch(/\b\d{6}\b/);
    await expectOk(call(app, 'POST', '/v1/auth/login', undefined, { email: u.email, password: next }));
  });
});

describe('new device sign-in notice', () => {
  const login = (email: string, ua: string, password = PW) =>
    app.inject({ method: 'POST', url: '/v1/auth/login', headers: { 'user-agent': ua }, payload: { email, password } });
  const notices = (email: string) =>
    app.ctx.db.sql.many<{ body: string }>(`SELECT body FROM outbound_messages WHERE recipient=$1 AND template='new_device_signin'`, [email]);

  it('emails once for a device label not seen before, with no code or link', async () => {
    const u = await register(app, 'creator');
    expect((await login(u.email, 'Mozilla/5.0 Chrome/120 Safari/537')).statusCode).toBe(200);
    const first = await notices(u.email);
    expect(first).toHaveLength(1);
    expect(first[0]!.body).toContain('Chrome browser');
    expect(first[0]!.body).not.toMatch(/\b\d{6}\b|https?:\/\//);
    // Same label again (even a newer browser version): no second notice.
    expect((await login(u.email, 'Mozilla/5.0 Chrome/121 Safari/537')).statusCode).toBe(200);
    expect(await notices(u.email)).toHaveLength(1);
  });

  it('sends nothing for a wrong password, and nothing on a repeat of the registration device', async () => {
    const u = await register(app, 'creator');
    expect((await login(u.email, 'Mozilla/5.0 Firefox/120', 'wrong-password-123')).statusCode).toBe(401);
    expect(await notices(u.email)).toHaveLength(0);
    // The test client registers without a user agent, which is labelled "Unknown device".
    expect((await app.inject({ method: 'POST', url: '/v1/auth/login', payload: { email: u.email, password: PW } })).statusCode).toBe(200);
    expect(await notices(u.email)).toHaveLength(0);
  });
});
