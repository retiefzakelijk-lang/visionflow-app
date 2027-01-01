/**
 * Background jobs (single-instance MVP; move to a queue/cron worker when scaling out):
 *  - expire offers past their expiry time;
 *  - remind businesses about content reviews and escalate overdue reviews to the admin queue;
 *  - tell creators when the cash-out hold on a deal has ended (no money moves here).
 * Auto-approval is deliberately NOT implemented (spec §9.5) until legal/provider terms allow it.
 */
import type { AppContext } from './context';
import { expireIfNeeded } from './services/offers';
import { dealParties, logActivity } from './services/deals';
import { notify } from './services/notifications';
import { audit } from './lib/audit';
import { runEngagementOnce } from './services/engagement';
import { purgeIdDocuments, purgeOutboundMessages } from './services/legal';

export async function runJobsOnce(ctx: AppContext) {
  await purgeIdDocuments(ctx).catch((e) => ctx.log.error(String(e)));
  await purgeOutboundMessages(ctx).catch((e) => ctx.log.error(String(e)));
  const expired = await ctx.db.sql.many<{ deal_id: string }>(
    `SELECT deal_id FROM offer_versions WHERE status='active' AND expires_at <= now() LIMIT 200`,
  );
  for (const { deal_id } of expired) await expireIfNeeded(ctx, deal_id).catch((e) => ctx.log.error(String(e)));

  const overdue = await ctx.db.sql.many<{ id: string; business_id: string; creator_id: string; reference: string }>(
    `SELECT d.id, d.business_id, d.creator_id, d.reference FROM deals d
      WHERE d.status='business_review' AND d.review_due_at < now()
        AND NOT EXISTS (SELECT 1 FROM deal_activity_events e WHERE e.deal_id=d.id AND e.type='review_overdue' AND e.created_at > d.review_due_at)
      LIMIT 100`,
  );
  for (const d of overdue) {
    await ctx.db.tx(async (sql) => {
      await logActivity(sql, d.id, { userId: null, role: 'system' }, 'review_overdue', 'The review window has passed. Our team has been asked to follow up.');
      const parties = await dealParties(sql, d);
      await notify(ctx, sql, parties.business_user_id, 'deadline_reminder', { reference: d.reference }, d.id);
      await audit(sql, { id: null, role: 'system' }, 'deal.review_overdue_escalated', 'deal', d.id);
    });
  }

  const ready = await ctx.db.sql.many<{ id: string; business_id: string; creator_id: string; reference: string }>(
    `SELECT d.id, d.business_id, d.creator_id, d.reference FROM deals d
      WHERE d.status='payout_pending' AND d.payout_available_at <= now()
        AND NOT EXISTS (SELECT 1 FROM notifications n WHERE n.deal_id=d.id AND n.type='cash_out_available')
      LIMIT 100`,
  );
  for (const d of ready) {
    await ctx.db.tx(async (sql) => {
      const parties = await dealParties(sql, d);
      await notify(ctx, sql, parties.creator_user_id, 'cash_out_available', { reference: d.reference }, d.id);
    });
  }
}

export function startJobs(ctx: AppContext): () => void {
  let running = false;
  const timer = setInterval(async () => {
    if (running) return;
    running = true;
    try {
      await runJobsOnce(ctx);
    } catch (e) {
      ctx.log.error(String(e));
    } finally {
      running = false;
    }
  }, 60_000);
  // Good-match pushes and marketing email: checked every 30 minutes, limited per person per week.
  const engagement = setInterval(() => void runEngagementOnce(ctx).catch((e) => ctx.log.error(String(e))), 30 * 60_000);
  return () => {
    clearInterval(timer);
    clearInterval(engagement);
  };
}
