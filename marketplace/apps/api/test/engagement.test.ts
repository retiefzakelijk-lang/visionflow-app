import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { runEngagementOnce, sendMarketingEmails, sendMatchPushes } from '../src/services/engagement';
import { call, createAdmin, createBusiness, createCreator, expectOk, setupApp } from './helpers';

let app: FastifyInstance;
let admin: Awaited<ReturnType<typeof createAdmin>>;
beforeAll(async () => {
  app = await setupApp();
  admin = await createAdmin(app);
  await app.ctx.db.sql.exec(
    `INSERT INTO platform_settings (key, value) VALUES ('engagement', '{"marketingEmailsPerWeek":7,"matchPushesPerWeek":7,"matchMinScore":0}') ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value`,
  );
});
afterAll(async () => app?.close());

describe('marketing email', () => {
  it('goes only to people who opted in, once per interval, with a working unsubscribe link', async () => {
    const yes = await createBusiness(app, { legal: 'verified' });
    const no = await createBusiness(app, { legal: 'verified' });
    await app.ctx.db.sql.exec(`UPDATE users SET marketing_consent=true WHERE id=$1`, [yes.userId]);
    const sent = await sendMarketingEmails(app.ctx);
    expect(sent).toBeGreaterThanOrEqual(1);
    const mails = await app.ctx.db.sql.many<{ recipient: string; body: string }>(`SELECT recipient, body FROM outbound_messages WHERE template='marketing_digest'`);
    expect(mails.some((m) => m.recipient === yes.email)).toBe(true);
    expect(mails.some((m) => m.recipient === no.email)).toBe(false);
    const mine = mails.find((m) => m.recipient === yes.email)!;
    expect(await sendMarketingEmails(app.ctx)).toBe(0);

    const link = /(https?:\/\/\S+\/v1\/unsubscribe\?\S+)/.exec(mine.body)![1]!;
    const path = link.replace(/^https?:\/\/[^/]+/, '');
    const bad = await app.inject({ method: 'GET', url: path.replace(/t=.{6}/, 't=000000') });
    expect(bad.statusCode).toBe(400);
    expect((await app.ctx.db.sql.one<{ marketing_consent: boolean }>(`SELECT marketing_consent FROM users WHERE id=$1`, [yes.userId])).marketing_consent).toBe(true);
    expect((await app.inject({ method: 'GET', url: path })).statusCode).toBe(200);
    expect((await app.ctx.db.sql.one<{ marketing_consent: boolean }>(`SELECT marketing_consent FROM users WHERE id=$1`, [yes.userId])).marketing_consent).toBe(false);
  });
});

describe('good match push', () => {
  it('sends one strong match, never the same business twice, and respects the person\'s choice', async () => {
    await createBusiness(app, { legal: 'verified' });
    const creator = await createCreator(app, admin, { legal: 'verified' });
    await expectOk(call(app, 'POST', '/v1/me/push-tokens', creator.token, { token: `ExponentPushToken[${creator.userId}]`, platform: 'ios' }));
    const first = await sendMatchPushes(app.ctx);
    const n = async () => Number((await app.ctx.db.sql.one<{ n: string }>(`SELECT count(*)::text AS n FROM notifications WHERE user_id=$1 AND type='perfect_match'`, [creator.userId])).n);
    expect(first).toBeGreaterThan(0);
    {
      expect(await n()).toBe(1);
      // Within 20 hours nothing more is sent to the same person.
      await sendMatchPushes(app.ctx);
      expect(await n()).toBe(1);
    }
    // Turning the push type off stops it, even after the pause has passed.
    await expectOk(call(app, 'PUT', '/v1/me/notification-preferences', creator.token, { push: { perfect_match: false }, email: {}, marketing: false }));
    await app.ctx.db.sql.exec(`UPDATE match_pushes SET created_at = now() - interval '2 days' WHERE user_id=$1`, [creator.userId]);
    const before = await n();
    await sendMatchPushes(app.ctx);
    expect(await n()).toBe(before);
  });

  it('stays quiet outside daytime hours in Dubai', async () => {
    expect(await runEngagementOnce(app.ctx, new Date('2026-12-17T22:00:00Z'))).toEqual({ pushes: 0, emails: 0 });
  });
});
