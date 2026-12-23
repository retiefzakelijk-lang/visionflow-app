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
