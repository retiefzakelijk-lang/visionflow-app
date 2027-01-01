import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { purgeOutboundMessages } from '../src/services/legal';
import { getSetting, setSetting } from '../src/services/settings';
import { createAdmin, setupApp } from './helpers';

let app: FastifyInstance;
let admin: Awaited<ReturnType<typeof createAdmin>>;
beforeAll(async () => {
  app = await setupApp();
  admin = await createAdmin(app);
});
afterAll(async () => app?.close());

const sql = () => app.ctx.db.sql;
async function addMessage(recipient: string, daysOld: number) {
  await sql().exec(
    `INSERT INTO outbound_messages (channel, recipient, template, subject, body, status, created_at) VALUES ('email',$1,'test','S','B','sent', now() - make_interval(days => $2::int))`,
    [recipient, daysOld],
  );
}
async function setDays(days: number) {
  const current = await getSetting(sql(), 'compliance');
  await setSetting(sql(), 'compliance', { ...current, outboundMessageRetentionDays: days }, admin.userId);
}
const count = async (r: string) => (await sql().one<{ n: number }>(`SELECT count(*)::int AS n FROM outbound_messages WHERE recipient=$1`, [r])).n;

describe('outgoing message log retention', () => {
  it('keeps every record while the period is 0 (default)', async () => {
    const r = 'keep-all@test.example';
    await addMessage(r, 400);
    await setDays(0);
    expect(await purgeOutboundMessages(app.ctx)).toBe(0);
    expect(await count(r)).toBe(1);
  });

  it('deletes only records older than the period and audits the count, without addresses', async () => {
    const oldR = 'old-record@test.example';
    const newR = 'new-record@test.example';
    await addMessage(oldR, 120);
    await addMessage(newR, 5);
    await setDays(90);
    expect(await purgeOutboundMessages(app.ctx)).toBeGreaterThanOrEqual(1);
    expect(await count(oldR)).toBe(0);
    expect(await count(newR)).toBe(1);
    const a = await sql().one<{ metadata: unknown }>(`SELECT metadata FROM audit_logs WHERE action='outbound_messages.purged' ORDER BY created_at DESC LIMIT 1`);
    expect(JSON.stringify(a.metadata)).not.toContain('@');
    await setDays(0);
  });

  it('refuses an out-of-range period in the staff settings route', async () => {
    const res = await app.inject({
      method: 'PUT',
      url: '/v1/admin/settings/compliance',
      headers: { authorization: `Bearer ${admin.token}` },
      payload: { requirePermitForActivation: false, showPermitStatusPublicly: true, requireBusinessReviewBeforeOffers: false, outboundMessageRetentionDays: -1 },
    });
    expect(res.statusCode).toBeGreaterThanOrEqual(400);
    expect(res.statusCode).toBeLessThan(500);
  });
});
