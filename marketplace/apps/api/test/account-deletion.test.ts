import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { agreedDeal, call, createAdmin, createBusiness, createCreator, expectOk, setupApp } from './helpers';

let app: FastifyInstance;
let admin: Awaited<ReturnType<typeof createAdmin>>;
beforeAll(async () => {
  app = await setupApp();
  admin = await createAdmin(app);
});
afterAll(async () => app?.close());

type Err = { error: { code: string; message: string } };
const PATH = '/v1/me/delete-account';

describe('account deletion', () => {
  it('refuses without the password or the confirmation word', async () => {
    const creator = await createCreator(app, admin);
    const wrongPassword = await call<Err>(app, 'POST', PATH, creator.token, { password: 'not-my-password', confirm: 'DELETE' });
    expect(wrongPassword.status).toBe(403);
    expect(wrongPassword.body.error.code).toBe('PASSWORD_INVALID');
    const noConfirm = await call<Err>(app, 'POST', PATH, creator.token, { password: 'correct-horse-42', confirm: 'delete' });
    expect(noConfirm.status).toBe(400);
    // Nothing changed.
    const row = await app.ctx.db.sql.one<{ status: string; email: string }>(`SELECT status, email FROM users WHERE id=$1`, [creator.userId]);
    expect(row.status).toBe('active');
    expect(row.email).toBe(creator.email);
    const none = await app.ctx.db.sql.one<{ n: number }>(`SELECT count(*)::int AS n FROM outbound_messages WHERE recipient=$1 AND template='account_deleted'`, [creator.email]);
    expect(none.n).toBe(0);
  });

  it('confirms the deletion by email to the former address, once', async () => {
    const creator = await createCreator(app, admin);
    await expectOk(call(app, 'POST', PATH, creator.token, { password: 'correct-horse-42', confirm: 'DELETE' }));
    const m = await app.ctx.db.sql.one<{ n: number; body: string }>(
      `SELECT count(*)::int AS n, max(body) AS body FROM outbound_messages WHERE recipient=$1 AND template='account_deleted'`,
      [creator.email],
    );
    expect(m.n).toBe(1);
    expect(m.body).not.toContain(creator.email);
  });

  it('is refused while a deal is in progress, for both sides', async () => {
    const business = await createBusiness(app, { legal: 'verified' });
    const creator = await createCreator(app, admin);
    await agreedDeal(app, business, creator);
    for (const who of [business, creator]) {
      const res = await call<Err>(app, 'POST', PATH, who.token, { password: 'correct-horse-42', confirm: 'DELETE' });
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('ACCOUNT_HAS_OPEN_WORK');
    }
  });

  it('staff accounts cannot delete themselves', async () => {
    const res = await call<Err>(app, 'POST', PATH, admin.token, { password: 'admin-password-42', confirm: 'DELETE' });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('STAFF_ACCOUNT');
  });

  it('erases personal data, ends every session and keeps the records', async () => {
    const creator = await createCreator(app, admin);
    await app.ctx.db.sql.exec(`INSERT INTO push_tokens (user_id, token, platform) VALUES ($1,$2,'ios')`, [creator.userId, `tok-${creator.userId}`]);
    await expectOk(call(app, 'POST', PATH, creator.token, { password: 'correct-horse-42', confirm: 'DELETE' }));

    const u = await app.ctx.db.sql.one<{ status: string; email: string; full_name: string; phone: string | null; password_hash: string | null; marketing_consent: boolean }>(
      `SELECT status, email, full_name, phone, password_hash, marketing_consent FROM users WHERE id=$1`,
      [creator.userId],
    );
    expect(u.status).toBe('deleted');
    expect(u.email).toMatch(/@deleted\.invalid$/);
    expect(u.full_name).toBe('Deleted user');
    expect(u.phone).toBeNull();
    expect(u.password_hash).toBeNull();
    expect(u.marketing_consent).toBe(false);

    const profile = await app.ctx.db.sql.one<{ display_name: string; bio: string | null; profile_status: string }>(
      `SELECT display_name, bio, profile_status FROM creator_profiles WHERE user_id=$1`,
      [creator.userId],
    );
    expect(profile.display_name).toBe('Deleted creator');
    expect(profile.bio).toBeNull();
    expect(profile.profile_status).toBe('suspended');
    expect(await app.ctx.db.sql.maybe(`SELECT 1 FROM push_tokens WHERE user_id=$1`, [creator.userId])).toBeNull();
    expect(await app.ctx.db.sql.maybe(`SELECT 1 FROM refresh_tokens WHERE user_id=$1`, [creator.userId])).toBeNull();
    expect(await app.ctx.db.sql.maybe(`SELECT 1 FROM audit_logs WHERE action='user.deleted' AND subject_id=$1`, [creator.userId])).toBeTruthy();

    // The old access token and the old login no longer work.
    expect((await call(app, 'GET', '/v1/me', creator.token)).status).toBe(401);
    const login = await call<Err>(app, 'POST', '/v1/auth/login', undefined, { email: creator.email, password: 'correct-horse-42' });
    expect(login.status).toBeGreaterThanOrEqual(400);
    // A second delete is refused.
    expect((await call(app, 'POST', PATH, creator.token, { password: 'correct-horse-42', confirm: 'DELETE' })).status).toBe(401);
  });
});
