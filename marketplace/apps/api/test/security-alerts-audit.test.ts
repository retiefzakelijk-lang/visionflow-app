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


async function login(email: string, ua: string, password = 'correct-horse-42') {
  const res = await app.inject({ method: 'POST', url: '/v1/auth/login', headers: { 'user-agent': ua }, payload: { email, password } });
  expect(res.statusCode).toBe(200);
  return res.json() as AuthSession;
}
const alerts = (email: string) =>
  app.ctx.db.sql.many<{ subject: string; body: string }>(`SELECT subject, body FROM outbound_messages WHERE recipient=$1 AND template='security_alert'`, [email]);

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
