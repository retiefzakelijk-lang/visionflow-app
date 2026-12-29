import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { call, expectOk, register, setupApp } from './helpers';

let app: FastifyInstance;
beforeAll(async () => {
  app = await setupApp();
});
afterAll(async () => app?.close());

async function backdate(userId: string, days: number) {
  await app.ctx.db.sql.exec(`UPDATE refresh_tokens SET created_at = now() - make_interval(days => $2) WHERE user_id=$1`, [userId, days]);
}

describe('absolute session lifetime (ASVS 7.3.2)', () => {
  it('still refreshes a session younger than SESSION_MAX_DAYS', async () => {
    const u = await register(app, 'creator');
    await backdate(u.userId, app.ctx.cfg.SESSION_MAX_DAYS - 5);
    await expectOk(call(app, 'POST', '/v1/auth/refresh', undefined, { refreshToken: u.refreshToken }));
  });

  it('refuses a refresh past the absolute lifetime and ends the whole session', async () => {
    const u = await register(app, 'creator');
    await backdate(u.userId, app.ctx.cfg.SESSION_MAX_DAYS + 1);
    const r = await call<{ error: { code: string } }>(app, 'POST', '/v1/auth/refresh', undefined, { refreshToken: u.refreshToken });
    expect(r.status).toBe(401);
    const open = await app.ctx.db.sql.one<{ n: string }>(`SELECT count(*) AS n FROM refresh_tokens WHERE user_id=$1 AND revoked_at IS NULL`, [u.userId]);
    expect(Number(open.n)).toBe(0);
    // Signing in again starts a new session.
    expect((await call(app, 'POST', '/v1/auth/login', undefined, { email: u.email, password: 'correct-horse-42' })).status).toBe(200);
  });
});
