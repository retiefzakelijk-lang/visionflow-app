import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { EarningsDTO, MetricSource, Platform, StatsDTO, StatsPerformer } from '@cm/shared';
import { DELIVERABLE_LABELS, PLATFORM_LABELS, nextStepLabel, type DealStatus, type DeliverableType } from '@cm/shared';
import { initials } from '../lib/format';
import { fileUrl } from '../services/uploads';
import { iso, maskReference } from '../lib/format';
import { quoteFor } from '../services/deals';
import { payoutAccountStatus } from '../services/payments';
import { getSetting } from '../services/settings';
import { requireRole } from '../server';

export async function statsRoutes(app: FastifyInstance) {
  const ctx = app.ctx;

  app.get('/stats', async (req): Promise<StatsDTO> => {
    const user = requireRole(req, 'business', 'creator');
    const q = z.object({ from: z.string().date().optional(), to: z.string().date().optional() }).parse(req.query);
    const to = q.to ? new Date(`${q.to}T23:59:59Z`) : new Date();
    const from = q.from ? new Date(`${q.from}T00:00:00Z`) : new Date(to.getTime() - 30 * 86400_000);
    const isBiz = user.role === 'business';
    const owner = isBiz ? user.businessId : user.creatorId;
    const col = isBiz ? 'd.business_id' : 'd.creator_id';
    const sql = ctx.db.sql;
    const empty: StatsDTO = {
      range: { from: from.toISOString(), to: to.toISOString() },
      totals: { completedDeals: 0, activeDeals: 0, waitingForReview: 0, views: 0, likes: 0, comments: 0, saves: 0, promoCodeUses: 0, linkClicks: 0, spendOrEarnings: 0 },
      viewsByDay: [], byCounterpart: [], performers: [], provenance: { platform_api: 0, creator_submitted: 0, admin_verified: 0 }, needsAttention: [], recentActivity: [],
    };
    if (!owner) return empty;

    const counts = await sql.one<{ completed: number; active: number; review: number }>(
      `SELECT count(*) FILTER (WHERE status='completed')::int AS completed,
              count(*) FILTER (WHERE status NOT IN ('completed','cancelled','expired','refunded','draft'))::int AS active,
              count(*) FILTER (WHERE status IN ('business_review','content_submitted'))::int AS review
         FROM deals d WHERE ${col}=$1`,
      [owner],
    );
    // Latest snapshot per deal within the range.
    const latest = await sql.many<{ deal_id: string; views: number | null; likes: number | null; comments: number | null; saves: number | null; promo_code_uses: number | null; link_clicks: number | null; shares: number | null; source: MetricSource; captured_at: Date; cp_id: string; cp_name: string; cp_upload: string | null; cp_demo: boolean; reference: string; agreed_terms: { platform?: Platform; deliverableType?: DeliverableType; quantity?: number } | null; post_url: string | null; amount: number }>(
      `SELECT DISTINCT ON (m.deal_id) m.*, ${isBiz ? 'c.id' : 'b.id'} AS cp_id, ${isBiz ? 'c.display_name' : 'b.business_name'} AS cp_name,
              ${isBiz ? 'c.avatar_upload_id' : 'b.logo_upload_id'} AS cp_upload, ${isBiz ? 'c.is_demo' : 'b.is_demo'} AS cp_demo, d.reference, d.agreed_terms,
              (SELECT l.url FROM deal_post_links l WHERE l.deal_id=d.id ORDER BY l.created_at DESC LIMIT 1) AS post_url,
              COALESCE((SELECT ${isBiz ? 'p.amount' : 'fc.creator_payout'} FROM payments p LEFT JOIN fee_calculations fc ON fc.id=p.fee_calculation_id
                         WHERE p.deal_id=d.id AND p.status IN ('succeeded','partially_refunded') LIMIT 1), 0)::bigint AS amount
         FROM deal_metrics_snapshots m JOIN deals d ON d.id=m.deal_id JOIN creator_profiles c ON c.id=d.creator_id JOIN business_profiles b ON b.id=d.business_id
        WHERE ${col}=$1 AND m.captured_at BETWEEN $2 AND $3 ORDER BY m.deal_id, m.captured_at DESC`,
      [owner, from, to],
    );
    const sum = (k: 'views' | 'likes' | 'comments' | 'saves' | 'promo_code_uses' | 'link_clicks') => latest.reduce((a, r) => a + (r[k] ?? 0), 0);
    const provenance: StatsDTO['provenance'] = { platform_api: 0, creator_submitted: 0, admin_verified: 0 };
    for (const r of latest) provenance[r.source] += 1;

    // Views by day = increase in views between consecutive snapshots of each deal.
    const series = await sql.many<{ day: string; views: number }>(
      `WITH s AS (
         SELECT m.deal_id, m.captured_at, m.views, COALESCE(m.views - lag(m.views) OVER (PARTITION BY m.deal_id ORDER BY m.captured_at), m.views) AS delta
           FROM deal_metrics_snapshots m JOIN deals d ON d.id=m.deal_id WHERE ${col}=$1 AND m.views IS NOT NULL)
       SELECT to_char(date_trunc('day', captured_at), 'YYYY-MM-DD') AS day, GREATEST(SUM(delta),0)::bigint AS views
         FROM s WHERE captured_at BETWEEN $2 AND $3 GROUP BY 1 ORDER BY 1`,
      [owner, from, to],
    );
    const byCp = new Map<string, { id: string; name: string; views: number; deals: number }>();
    for (const r of latest) {
      const e = byCp.get(r.cp_id) ?? { id: r.cp_id, name: r.cp_name, views: 0, deals: 0 };
      e.views += r.views ?? 0;
      e.deals += 1;
      byCp.set(r.cp_id, e);
    }
    // One row per influencer (or per business, for a creator), each with its posts.
    const perf = new Map<string, StatsPerformer>();
    for (const r of latest) {
      const e = perf.get(r.cp_id) ?? {
        id: r.cp_id, name: r.cp_name, avatarUrl: fileUrl(ctx, r.cp_upload), initials: initials(r.cp_name), isDemo: r.cp_demo,
        posts: 0, views: 0, likes: 0, comments: 0, saves: 0, engagementBps: null, amount: 0, costPerThousandViews: null, items: [],
      };
      const t = r.agreed_terms ?? {};
      const qty = t.quantity && t.quantity > 1 ? `${t.quantity} × ` : '';
      const label = t.deliverableType ? (DELIVERABLE_LABELS[t.deliverableType] ?? t.deliverableType) : null;
      const named = !!label && !!t.platform && label.toLowerCase().includes(PLATFORM_LABELS[t.platform].toLowerCase());
      const title = label ? `${qty}${label}${t.platform && !named ? ` on ${PLATFORM_LABELS[t.platform]}` : ''}` : r.reference;
      e.items.push({
        dealId: r.deal_id, reference: r.reference, title, platform: t.platform ?? null, postUrl: r.post_url,
        views: Number(r.views ?? 0), likes: Number(r.likes ?? 0), comments: Number(r.comments ?? 0), saves: Number(r.saves ?? 0), shares: Number(r.shares ?? 0),
        promoCodeUses: Number(r.promo_code_uses ?? 0), linkClicks: Number(r.link_clicks ?? 0), amount: Number(r.amount), source: r.source, capturedAt: iso(r.captured_at)!,
      });
      perf.set(r.cp_id, e);
    }
    const performers = [...perf.values()].map((e) => {
      const tot = (k: 'views' | 'likes' | 'comments' | 'saves' | 'amount') => e.items.reduce((a, i) => a + i[k], 0);
      const views = tot('views');
      const amount = tot('amount');
      const interactions = tot('likes') + tot('comments') + tot('saves');
      return {
        ...e, posts: e.items.length, views, likes: tot('likes'), comments: tot('comments'), saves: tot('saves'), amount,
        engagementBps: views > 0 ? Math.round((interactions * 10000) / views) : null,
        costPerThousandViews: views > 0 && amount > 0 ? Math.round((amount * 1000) / views) : null,
        items: e.items.sort((a, b) => b.views - a.views),
      };
    }).sort((a, b) => b.views - a.views);
    const money = await sql.one<{ total: number }>(
      isBiz
        ? `SELECT COALESCE(SUM(p.amount),0)::bigint AS total FROM payments p JOIN deals d ON d.id=p.deal_id WHERE ${col}=$1 AND p.status IN ('succeeded','partially_refunded') AND p.succeeded_at BETWEEN $2 AND $3`
        : `SELECT COALESCE(SUM(po.amount),0)::bigint AS total FROM payouts po JOIN deals d ON d.id=po.deal_id WHERE ${col}=$1 AND po.status='paid' AND po.updated_at BETWEEN $2 AND $3`,
      [owner, from, to],
    );
    const attention = await sql.many<{ id: string; reference: string; status: DealStatus; pending_role: string | null }>(
      `SELECT d.id, d.reference, d.status,
              (SELECT CASE WHEN ov.sender_role='business' THEN 'creator' ELSE 'business' END FROM offer_versions ov WHERE ov.deal_id=d.id AND ov.status='active') AS pending_role
         FROM deals d WHERE ${col}=$1 AND d.status IN (${isBiz
           ? `'offer_sent','counter_offered','accepted_pending_payment','business_review','live_post_submitted'`
           : `'offer_sent','counter_offered','payment_funded','in_progress','changes_requested','awaiting_live_post'`}) ORDER BY d.updated_at DESC LIMIT 10`,
      [owner],
    );
    const viewer = isBiz ? 'business' : 'creator';
    const needsAttention = attention
      .filter((a) => !['offer_sent', 'counter_offered'].includes(a.status) || a.pending_role === viewer)
      .map((a) => ({ dealId: a.id, reference: a.reference, label: nextStepLabel(a.status, viewer, a.pending_role as never) }));
    const activity = await sql.many<{ deal_id: string; reference: string; description: string; created_at: Date }>(
      `SELECT e.deal_id, d.reference, e.description, e.created_at FROM deal_activity_events e JOIN deals d ON d.id=e.deal_id WHERE ${col}=$1 ORDER BY e.created_at DESC LIMIT 10`,
      [owner],
    );
    return {
      range: { from: from.toISOString(), to: to.toISOString() },
      totals: {
        completedDeals: counts.completed,
        activeDeals: counts.active,
        waitingForReview: counts.review,
        views: sum('views'),
        likes: sum('likes'),
        comments: sum('comments'),
        saves: sum('saves'),
        promoCodeUses: sum('promo_code_uses'),
        linkClicks: sum('link_clicks'),
        spendOrEarnings: money.total,
      },
      viewsByDay: series.map((s) => ({ date: s.day, views: s.views })),
      byCounterpart: [...byCp.values()].sort((a, b) => b.views - a.views),
      performers,
      provenance,
      needsAttention,
      recentActivity: activity.map((a) => ({ dealId: a.deal_id, reference: a.reference, description: a.description, createdAt: iso(a.created_at)! })),
    };
  });

  app.get('/earnings', async (req): Promise<EarningsDTO> => {
    const user = requireRole(req, 'creator');
    const rows = await ctx.db.sql.many<{
      id: string; reference: string; status: DealStatus; business_name: string; business_id: string; creator_id: string; agreed_price: number | null; updated_at: Date; payout_available_at: Date | null;
      creator_fee: number | null; creator_payout: number | null; payout_status: string | null; payout_ref: string | null; payout_amount: number | null; paid: boolean;
    }>(
      `SELECT d.id, d.reference, d.status, d.business_id, d.creator_id, b.business_name, d.agreed_price, d.updated_at, d.payout_available_at,
              fc.creator_fee, fc.creator_payout, po.status AS payout_status, po.provider_reference AS payout_ref, po.amount AS payout_amount,
              (p.id IS NOT NULL) AS paid
         FROM deals d JOIN business_profiles b ON b.id=d.business_id
         LEFT JOIN payments p ON p.deal_id=d.id AND p.status IN ('succeeded','partially_refunded')
         LEFT JOIN fee_calculations fc ON fc.id=p.fee_calculation_id
         LEFT JOIN LATERAL (SELECT * FROM payouts WHERE deal_id=d.id ORDER BY created_at DESC LIMIT 1) po ON true
        WHERE d.creator_id=$1 AND d.agreed_price IS NOT NULL AND d.status NOT IN ('cancelled','expired','refunded')
        ORDER BY d.updated_at DESC LIMIT 200`,
      [user.creatorId],
    );
    const release = await getSetting(ctx.db.sql, 'payout_release');
    let pending = 0;
    let onHold = 0;
    let available = 0;
    let processing = 0;
    let paid = 0;
    // Deals not paid yet have no fee snapshot: show the current server quote, not the gross price.
    const estimates = new Map<string, { fee: number; net: number }>();
    for (const r of rows) {
      if (r.creator_payout === null && r.agreed_price) {
        const q = await quoteFor(ctx.db.sql, r, r.agreed_price);
        estimates.set(r.id, { fee: q.creatorFee, net: q.creatorPayout });
      }
    }
    const transactions: EarningsDTO['transactions'] = rows.map((r) => {
      const est = estimates.get(r.id);
      const net = r.creator_payout ?? est?.net ?? 0;
      let status: EarningsDTO['transactions'][number]['status'];
      if (!r.paid) status = 'awaiting_payment';
      else if (r.payout_status === 'paid') status = 'paid';
      else if (r.payout_status === 'processing') status = 'payout_processing';
      else if (r.payout_status === 'failed') status = 'failed';
      else if (r.status === 'disputed' || r.status === 'on_hold') status = 'on_hold';
      else if (r.status === 'payout_pending') status = 'payout_pending';
      else status = 'in_progress';
      const availableAt = status === 'payout_pending' ? r.payout_available_at : null;
      const canCashOut = status === 'payout_pending' && release.creatorCashOut && !!availableAt && availableAt.getTime() <= Date.now();
      if (status === 'paid') paid += r.payout_amount ?? net;
      else if (status === 'payout_processing') processing += net;
      else if (canCashOut) available += net;
      else if (availableAt) onHold += net;
      else if (r.paid) pending += net;
      return {
        dealId: r.id,
        dealReference: r.reference,
        businessName: r.business_name,
        grossAmount: r.agreed_price ?? 0,
        platformFee: r.creator_fee ?? est?.fee ?? 0,
        otherDeductions: 0,
        netPayout: net,
        status,
        date: iso(r.updated_at)!,
        providerReferenceMasked: maskReference(r.payout_ref),
        availableAt: iso(availableAt),
        canCashOut,
      };
    });
    return {
      pendingAmount: pending,
      onHoldAmount: onHold,
      availableAmount: available,
      creatorCashOutEnabled: release.creatorCashOut,
      processingAmount: processing,
      paidAmount: paid,
      payoutAccountStatus: await payoutAccountStatus(ctx, user.creatorId!),
      walletSupported: ctx.payments.walletSupported,
      transactions,
    };
  });
}
