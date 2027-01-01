import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { call, createAdmin, createBusiness, createCreator, expectOk, setupApp } from './helpers';

let app: FastifyInstance;
let admin: Awaited<ReturnType<typeof createAdmin>>;
beforeAll(async () => {
  app = await setupApp();
  admin = await createAdmin(app);
});
afterAll(async () => app?.close());

type Err = { error: { code: string } };
const PATH = '/v1/me/data-export';

describe('personal data export', () => {
  it('needs a signed-in user and the correct password', async () => {
    const creator = await createCreator(app, admin);
    expect((await call<Err>(app, 'POST', PATH, undefined, { password: 'correct-horse-42' })).status).toBe(401);
    const wrong = await call<Err>(app, 'POST', PATH, creator.token, { password: 'not-my-password' });
    expect(wrong.status).toBe(403);
    expect(wrong.body.error.code).toBe('PASSWORD_INVALID');
    // A refused request sends no notice.
    const none0 = await app.ctx.db.sql.one<{ n: number }>(`SELECT count(*)::int AS n FROM outbound_messages WHERE recipient=$1 AND template='data_export'`, [creator.email]);
    expect(none0.n).toBe(0);
    const none = await call<Err>(app, 'POST', PATH, creator.token, {});
    expect(none.status).toBe(403);
    expect((await call<Err>(app, 'POST', PATH, creator.token, { password: 'correct-horse-42', extra: 1 })).status).toBe(400);
  });

  it('emails the owner a notice without the data in it', async () => {
    const creator = await createCreator(app, admin);
    await expectOk(call(app, 'POST', PATH, creator.token, { password: 'correct-horse-42' }));
    const m = await app.ctx.db.sql.one<{ n: number; body: string }>(
      `SELECT count(*)::int AS n, max(body) AS body FROM outbound_messages WHERE recipient=$1 AND template='data_export'`,
      [creator.email],
    );
    expect(m.n).toBe(1);
    expect(m.body).not.toContain(creator.email);
    expect(m.body).not.toMatch(/password_hash|token/i);
  });

  it('returns the own records only, with no secrets and no other user', async () => {
    const creator = await createCreator(app, admin);
    const other = await createBusiness(app, { legal: 'verified' });
    const res = await expectOk(call<{ account: { email: string }; creator: unknown; business: unknown }>(app, 'POST', PATH, creator.token, { password: 'correct-horse-42' }));
    expect(res.account.email).toBe(creator.email);
    expect(res.creator).toBeTruthy();
    expect(res.business).toBeNull();
    const text = JSON.stringify(res);
    expect(text).not.toContain('password_hash');
    expect(text).not.toContain('mfa_secret');
    expect(text).not.toContain(other.email);
    expect(text).not.toMatch(/\$argon2|\$2[aby]\$|scrypt/i);
    const log = await app.ctx.db.sql.one<{ n: string }>(`SELECT count(*) AS n FROM audit_logs WHERE action='user.data_exported' AND subject_id=$1`, [creator.userId]);
    expect(Number(log.n)).toBe(1);
  });

  it('is limited to three a hour and not repeatable without limit', async () => {
    const business = await createBusiness(app, { legal: 'verified' });
    for (let i = 0; i < 3; i++) await expectOk(call(app, 'POST', PATH, business.token, { password: 'correct-horse-42' }));
    expect((await call<Err>(app, 'POST', PATH, business.token, { password: 'correct-horse-42' })).status).toBe(429);
  });
});
