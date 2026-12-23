import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import type { AuthSession } from '@cm/shared';
import { call, createAdmin, createBusiness, expectOk, register, setupApp } from './helpers';
import { verifyAuditChain } from '../src/services/security';

let app: FastifyInstance;
beforeAll(async () => {
  app = await setupApp();
});
afterAll(async () => app?.close());

type Err = { error: { code: string } };
type Sessions = { items: { id: string; device: string }[] };

async function login(email: string, ua: string, password = 'correct-horse-42') {
  const res = await app.inject({ method: 'POST', url: '/v1/auth/login', headers: { 'user-agent': ua }, payload: { email, password } });
  expect(res.statusCode).toBe(200);
  return res.json() as AuthSession;
}
const alerts = (email: string) =>
  app.ctx.db.sql.many<{ subject: string; body: string }>(`SELECT subject, body FROM outbound_messages WHERE recipient=$1 AND template='security_alert'`, [email]);

describe('sessions', () => {
  it('lists sessions, ends one, and the ended refresh token stops working', async () => {
    const u = await register(app, 'business');
    const phone = await login(u.email, 'Expo/1.0 (Android 14) okhttp');
    const list = await expectOk(call<Sessions>(app, 'GET', '/v1/me/sessions', phone.accessToken));
    expect(list.items.length).toBeGreaterThanOrEqual(2);
    expect(list.items.some((s) => s.device === 'App on Android')).toBe(true);
    const target = list.items.find((s) => s.device === 'App on Android')!;
    expect((await call(app, 'DELETE', `/v1/me/sessions/${target.id}`, phone.accessToken)).status).toBe(204);
    const refresh = await call<Err>(app, 'POST', '/v1/auth/refresh', undefined, { refreshToken: phone.refreshToken });
    expect(refresh.status).toBe(401);
    // Ending a session also retires the access tokens, so this device renews through its own session first.
    expect((await call(app, 'GET', '/v1/me/sessions', u.token)).status).toBe(401);
    const renewed = await expectOk(call<AuthSession>(app, 'POST', '/v1/auth/refresh', undefined, { refreshToken: u.refreshToken }));
    const again = await call<Err>(app, 'DELETE', `/v1/me/sessions/${target.id}`, renewed.accessToken);
    expect(again.status).toBe(404);
  });

  it('cannot end somebody else\'s session', async () => {
    const a = await register(app, 'business');
    const b = await register(app, 'creator');
    const sessionsA = await expectOk(call<Sessions>(app, 'GET', '/v1/me/sessions', a.token));
    const res = await call<Err>(app, 'DELETE', `/v1/me/sessions/${sessionsA.items[0]!.id}`, b.token);
    expect(res.status).toBe(404);
    const still = await expectOk(call<Sessions>(app, 'GET', '/v1/me/sessions', a.token));
    expect(still.items.length).toBe(sessionsA.items.length);
    expect((await call(app, 'GET', '/v1/me/sessions')).status).toBe(401);
  });

  it('signs out every other device and keeps the current one', async () => {
    const u = await register(app, 'creator');
    const second = await login(u.email, 'Mozilla/5.0 (Windows NT 10.0) Chrome/120 Safari');
    const third = await login(u.email, 'Mozilla/5.0 (Macintosh; Intel Mac OS X) Safari');
    const bad = await call<Err>(app, 'POST', '/v1/me/sessions/revoke-others', third.accessToken, { refreshToken: 'x'.repeat(40) });
    expect(bad.status).toBe(400);
    const ended = await expectOk(call<{ ended: number }>(app, 'POST', '/v1/me/sessions/revoke-others', third.accessToken, { refreshToken: third.refreshToken }));
    expect(ended.ended).toBeGreaterThanOrEqual(2);
    expect((await call(app, 'POST', '/v1/auth/refresh', undefined, { refreshToken: second.refreshToken })).status).toBe(401);
    expect((await call(app, 'POST', '/v1/auth/refresh', undefined, { refreshToken: u.refreshToken })).status).toBe(401);
    expect((await call(app, 'POST', '/v1/auth/refresh', undefined, { refreshToken: third.refreshToken })).status).toBe(200);
  });
});

describe('security alerts', () => {
  it('emails the owner about a new device, not about a known one, and never includes a code', async () => {
    const u = await register(app, 'business');
    await login(u.email, 'Expo/1.0 (iPhone) CFNetwork');
    const before = (await alerts(u.email)).length;
    await login(u.email, 'Expo/1.0 (iPhone) CFNetwork');
    expect((await alerts(u.email)).length).toBe(before);
    await login(u.email, 'Mozilla/5.0 (X11; Linux x86_64) Firefox/121.0');
    const after = await alerts(u.email);
    expect(after.length).toBe(before + 1);
    expect(after.at(-1)!.subject).toBe('New sign-in to your account');
    expect(/\d{6}/.test(after.at(-1)!.body)).toBe(false);
  });

  it('does not alert on the first sign-in after registering from the same device', async () => {
    const u = await register(app, 'creator');
    expect((await alerts(u.email)).length).toBe(0);
  });
});

describe('audit chain', () => {
  it('verifies, and shows the first changed row when someone edits the log', async () => {
    const admin = await createAdmin(app, ['audit.view']);
    await createBusiness(app);
    const ok = await expectOk(call<{ ok: boolean; checked: number }>(app, 'GET', '/v1/admin/audit-chain', admin.token));
    expect(ok.ok).toBe(true);
    expect(ok.checked).toBeGreaterThan(0);

    const sql = app.ctx.db.sql;
    const victim = await sql.one<{ id: string; seq: string }>(`SELECT id, seq FROM audit_logs WHERE row_hash IS NOT NULL ORDER BY seq LIMIT 1`);
    // Only a database owner can do this. It is what an attacker with database access would try.
    await sql.exec(`ALTER TABLE audit_logs DISABLE TRIGGER audit_logs_no_update`);
    try {
      await sql.exec(`UPDATE audit_logs SET action='user.nothing_happened' WHERE id=$1`, [victim.id]);
      const bad = await verifyAuditChain(sql);
      expect(bad.ok).toBe(false);
      expect(bad.firstBrokenSeq).toBe(Number(victim.seq));
      const viaApi = await expectOk(call<{ ok: boolean }>(app, 'GET', '/v1/admin/audit-chain', admin.token));
      expect(viaApi.ok).toBe(false);
    } finally {
      await sql.exec(`ALTER TABLE audit_logs ENABLE TRIGGER audit_logs_no_update`);
    }
  });

  it('is refused for non-staff and for staff without the audit permission', async () => {
    const u = await register(app, 'business');
    expect((await call(app, 'GET', '/v1/admin/audit-chain', u.token)).status).toBe(403);
    const support = await createAdmin(app, [], 'support');
    expect((await call(app, 'GET', '/v1/admin/audit-chain', support.token)).status).toBe(403);
  });
});
