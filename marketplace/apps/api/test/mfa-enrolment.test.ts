import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AuthSession } from '@cm/shared';
import { hashPassword } from '../src/auth/password';
import { totpAt } from '../src/auth/totp';
import { call, expectOk, setupApp } from './helpers';

type Err = { error: { code: string } };
let app: FastifyInstance;
beforeAll(async () => {
  app = await setupApp();
});
afterAll(async () => {
  await app.close();
});

async function staffWithoutMfa() {
  const email = `staff-${randomUUID().slice(0, 8)}@test.example`;
  await app.ctx.db.sql.exec(
    `INSERT INTO users (email, password_hash, full_name, role, permissions, email_verified_at) VALUES ($1,$2,'Test Staff','admin',$3,now())`,
    [email, await hashPassword('admin-password-42'), []],
  );
  const s = await expectOk(call<AuthSession>(app, 'POST', '/v1/auth/login', undefined, { email, password: 'admin-password-42' }));
  return { email, token: s.accessToken, userId: s.user.id };
}

describe('staff MFA enrolment re-authentication (ASVS 7.5.1)', () => {
  it('refuses setup without or with a wrong password, and sends a notice when MFA is enabled', async () => {
    const a = await staffWithoutMfa();
    const none = await call<Err>(app, 'POST', '/v1/auth/mfa/setup', a.token, {});
    expect(none.status).toBe(400);
    const wrong = await call<Err>(app, 'POST', '/v1/auth/mfa/setup', a.token, { currentPassword: 'not-the-password-1' });
    expect(wrong.status).toBe(400);
    expect(wrong.body.error.code).toBe('CURRENT_PASSWORD_INVALID');
    const pending = await app.ctx.db.sql.one<{ mfa_secret: string | null }>(`SELECT mfa_secret FROM users WHERE id=$1`, [a.userId]);
    expect(pending.mfa_secret).toBeNull();

    const ok = await expectOk(call<{ secret: string }>(app, 'POST', '/v1/auth/mfa/setup', a.token, { currentPassword: 'admin-password-42' }));
    const bad = await call<Err>(app, 'POST', '/v1/auth/mfa/enable', a.token, { code: '000000' });
    expect(bad.status).toBe(400);
    const noMail = await app.ctx.db.sql.one<{ n: number }>(`SELECT count(*)::int AS n FROM outbound_messages WHERE recipient=$1 AND template='mfa_enabled'`, [a.email]);
    expect(noMail.n).toBe(0);
    await expectOk(call<AuthSession>(app, 'POST', '/v1/auth/mfa/enable', a.token, { code: totpAt(ok.secret) }));
    const mail = await app.ctx.db.sql.one<{ n: number; body: string }>(`SELECT count(*)::int AS n, max(body) AS body FROM outbound_messages WHERE recipient=$1 AND template='mfa_enabled'`, [a.email]);
    expect(mail.n).toBe(1);
    expect(mail.body).not.toContain(ok.secret);
  });
});
