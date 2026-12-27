import { createHmac, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { call, expectOk, register, setupApp } from './helpers';
import { unsubscribeUrl } from '../src/services/engagement';

const SECRET = 'whsec_' + Buffer.from('test-webhook-secret-0123456789ab').toString('base64');
process.env.RESEND_WEBHOOK_SECRET = SECRET;
const OLD_SECRET = 'whsec_' + Buffer.from('retired-secret-0123456789abcdef').toString('base64');

let app: FastifyInstance;
beforeAll(async () => { app = await setupApp(); });
afterAll(async () => app?.close());

function sign(body: string, over: { id?: string; ts?: number; secret?: string } = {}) {
  const id = over.id ?? `msg_${randomUUID()}`;
  const ts = String(over.ts ?? Math.floor(Date.now() / 1000));
  const key = Buffer.from((over.secret ?? SECRET).slice(6), 'base64');
  const sig = createHmac('sha256', key).update(`${id}.${ts}.${body}`).digest('base64');
  return { 'svix-id': id, 'svix-timestamp': ts, 'svix-signature': `v1,${sig}`, 'content-type': 'application/json' };
}
async function hook(event: unknown, headers?: Record<string, string>) {
  const body = JSON.stringify(event);
  const res = await app.inject({ method: 'POST', url: '/v1/webhooks/email', headers: headers ?? sign(body), payload: body });
  return { status: res.statusCode, body: res.json() as { result?: string } };
}
const mailTo = (to: string, template: string, body = 'Your code is 111222') => app.ctx.email.send({ to, template, subject: 'S', body });
const statuses = async (to: string) => (await app.ctx.db.sql.many<{ template: string; status: string }>(`SELECT template, status FROM outbound_messages WHERE recipient=$1 ORDER BY created_at`, [to])).map((r) => `${r.template}:${r.status}`);

describe('email webhook secret rotation', () => {
  it('accepts the previous secret only while it is configured', async () => {
    const ev = { type: 'email.delivered', data: { email_id: 'rot-1', to: ['rot@test.example'] } };
    const body = JSON.stringify(ev);
    const send = () => app.inject({ method: 'POST', url: '/v1/webhooks/email', headers: sign(body, { secret: OLD_SECRET }), payload: body });
    expect((await send()).statusCode).toBe(401);
    const cfg = app.ctx.cfg as { RESEND_WEBHOOK_SECRET_PREVIOUS?: string };
    cfg.RESEND_WEBHOOK_SECRET_PREVIOUS = OLD_SECRET;
    try {
      expect((await send()).statusCode).toBe(200);
      expect((await hook(ev)).status).toBe(200);
    } finally {
      cfg.RESEND_WEBHOOK_SECRET_PREVIOUS = undefined;
    }
    expect((await send()).statusCode).toBe(401);
  });
});

describe('email provider webhook', () => {
  it('refuses unsigned, wrongly signed and stale messages, and changes nothing', async () => {
    const ev = { type: 'email.bounced', data: { email_id: 'x', to: ['nobody@test.example'], bounce: { type: 'Permanent' } } };
    expect((await hook(ev, { 'content-type': 'application/json' })).status).toBe(401);
    expect((await hook(ev, sign(JSON.stringify(ev), { secret: 'whsec_' + Buffer.from('another-secret-another-secret-00').toString('base64') }))).status).toBe(401);
    expect((await hook(ev, sign(JSON.stringify(ev), { ts: Math.floor(Date.now() / 1000) - 3600 }))).status).toBe(401);
    const tampered = sign(JSON.stringify(ev));
    const res = await app.inject({ method: 'POST', url: '/v1/webhooks/email', headers: tampered, payload: JSON.stringify({ ...ev, data: { ...ev.data, to: ['someone-else@test.example'] } }) });
    expect(res.statusCode).toBe(401);
    expect(await app.ctx.db.sql.maybe(`SELECT 1 FROM email_suppressions WHERE email='nobody@test.example'`)).toBeNull();
  });

  it('stops all mail to an address after a permanent bounce, and repeating the report is harmless', async () => {
    const to = `bounce-${randomUUID().slice(0, 6)}@test.example`;
    await mailTo(to, 'verify_email');
    const ev = { type: 'email.bounced', data: { email_id: 'em_b', to: [to.toUpperCase()], bounce: { type: 'Permanent' } } };
    expect((await hook(ev)).body.result).toBe('suppressed_bounce');
    expect((await hook(ev)).body.result).toBe('suppressed_bounce');
    await mailTo(to, 'verify_email');
    await mailTo(to, 'marketing_digest');
    expect(await statuses(to)).toEqual(['verify_email:sent', 'verify_email:skipped', 'marketing_digest:skipped']);
  });

  it('does not suppress an address after a temporary bounce', async () => {
    const to = `soft-${randomUUID().slice(0, 6)}@test.example`;
    expect((await hook({ type: 'email.bounced', data: { email_id: 'em_s', to: [to], bounce: { type: 'Transient' } } })).body.result).toBe('bounced');
    await mailTo(to, 'verify_email');
    expect(await statuses(to)).toEqual(['verify_email:sent']);
  });

  it('turns product news off after a spam complaint, but account mail still arrives', async () => {
    const u = await register(app, 'creator');
    await app.ctx.db.sql.exec(`UPDATE users SET marketing_consent=true WHERE id=$1`, [u.userId]);
    expect((await hook({ type: 'email.complained', data: { email_id: 'em_c', to: [u.email] } })).body.result).toBe('complained');
    expect((await app.ctx.db.sql.one<{ marketing_consent: boolean }>(`SELECT marketing_consent FROM users WHERE id=$1`, [u.userId])).marketing_consent).toBe(false);
    await mailTo(u.email, 'marketing_digest');
    await mailTo(u.email, 'security_alert');
    const s = await statuses(u.email);
    expect(s).toContain('marketing_digest:skipped');
    expect(s).toContain('security_alert:sent');
    // Choosing news again does not lift a spam complaint.
    await expectOk(call(app, 'PUT', '/v1/me/notification-preferences', u.token, { push: {}, email: {}, marketing: true }));
    expect((await app.ctx.db.sql.one<{ reason: string }>(`SELECT reason FROM email_suppressions WHERE email=$1`, [u.email.toLowerCase()])).reason).toBe('complained');
  });

  it('records delivery status against the message the provider reported on', async () => {
    const to = `status-${randomUUID().slice(0, 6)}@test.example`;
    const ref = `em_${randomUUID()}`;
    await app.ctx.db.sql.exec(`INSERT INTO outbound_messages (channel, recipient, template, subject, body, status, provider_reference) VALUES ('email',$1,'verify_email','S','x','sent',$2)`, [to, ref]);
    expect((await hook({ type: 'email.delivered', data: { email_id: ref, to: [to] } })).body.result).toBe('delivered');
    expect((await app.ctx.db.sql.one<{ delivery_status: string }>(`SELECT delivery_status FROM outbound_messages WHERE provider_reference=$1`, [ref])).delivery_status).toBe('delivered');
    expect((await hook({ type: 'email.opened', data: { email_id: ref } })).body.result).toBe('ignored');
  });
});

describe('one-click unsubscribe', () => {
  it('works from the mail provider button, needs the signed link, and can be undone by choosing news again', async () => {
    const u = await register(app, 'business');
    await app.ctx.db.sql.exec(`UPDATE users SET marketing_consent=true WHERE id=$1`, [u.userId]);
    const url = new URL(unsubscribeUrl(app.ctx, u.userId));
    const bad = await app.inject({ method: 'POST', url: `/v1/unsubscribe?u=${u.userId}&t=${'0'.repeat(64)}`, payload: 'List-Unsubscribe=One-Click', headers: { 'content-type': 'application/x-www-form-urlencoded' } });
    expect(bad.statusCode).toBe(400);
    expect((await app.ctx.db.sql.one<{ marketing_consent: boolean }>(`SELECT marketing_consent FROM users WHERE id=$1`, [u.userId])).marketing_consent).toBe(true);

    const ok = await app.inject({ method: 'POST', url: url.pathname + url.search, payload: 'List-Unsubscribe=One-Click', headers: { 'content-type': 'application/x-www-form-urlencoded' } });
    expect(ok.statusCode).toBe(200);
    expect((await app.ctx.db.sql.one<{ marketing_consent: boolean }>(`SELECT marketing_consent FROM users WHERE id=$1`, [u.userId])).marketing_consent).toBe(false);
    await mailTo(u.email, 'marketing_digest');
    expect(await statuses(u.email)).toContain('marketing_digest:skipped');

    await expectOk(call(app, 'PUT', '/v1/me/notification-preferences', u.token, { push: {}, email: {}, marketing: true }));
    expect(await app.ctx.db.sql.maybe(`SELECT 1 FROM email_suppressions WHERE email=$1`, [u.email.toLowerCase()])).toBeNull();
  });
});
