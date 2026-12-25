import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  DEAL_LIST_GROUPS,
  calculateQuote,
  cancelDealSchema,
  checkoutSessionSchema,
  contentSubmissionSchema,
  counterOfferSchema,
  createOfferSchema,
  dealListSchema,
  disputeSchema,
  metricsSnapshotSchema,
  offerTermsSchema,
  postConfirmSchema,
  postLinkSchema,
  ratingSchema,
  respondOfferSchema,
  reviewDecisionSchema,
} from '@cm/shared';
import { iso } from '../lib/format';
import {
  buildDealDetail,
  loadDealForUser,
  quoteFor,
  summaryRows,
  toSummary,
} from '../services/deals';
import {
  addMetrics,
  openDispute,
  precheckContent,
  rateDeal,
  reviewContent,
  reviewPostLink,
  startWork,
  submitContent,
  submitPostLink,
} from '../services/delivery';
import {
  acceptOffer,
  cancelDeal,
  counterOffer,
  createOffer,
  declineOffer,
  expireIfNeeded,
  sendDraft,
} from '../services/offers';
import { checkoutQuote, createCheckoutSession, creatorCashOut, reconcilePayment } from '../services/payments';
import { getFeeSettings } from '../services/settings';
import { parse, requireRole, requireUser } from '../server';

const idParam = z.object({ id: z.string().uuid() });

export async function dealRoutes(app: FastifyInstance) {
  const ctx = app.ctx;
  const detail = (id: string, req: Parameters<typeof requireUser>[0]) => buildDealDetail(ctx, ctx.db.sql, id, requireUser(req));

  app.get('/deals', async (req) => {
    const user = requireRole(req, 'business', 'creator');
    const q = parse(dealListSchema, req.query);
    const where: string[] = [user.role === 'business' ? 'd.business_id = $1' : 'd.creator_id = $1'];
    const params: unknown[] = [user.role === 'business' ? user.businessId : user.creatorId];
    if (!params[0]) return { items: [], nextCursor: null, total: 0, counts: {} };
    if (q.group) {
      params.push(DEAL_LIST_GROUPS[q.group]);
      where.push(`d.status = ANY($2)`);
    }
    // Creators never see a business's unsent drafts.
    if (user.role === 'creator') where.push(`d.status <> 'draft'`);
    const rows = await summaryRows(ctx.db.sql, where.join(' AND '), params, q.limit + 1, q.cursor);
    const items = await Promise.all(rows.slice(0, q.limit).map((r) => toSummary(ctx, r, user.role as 'business' | 'creator')));
    const countRows = await ctx.db.sql.many<{ status: string; n: number }>(
      `SELECT status, count(*)::int AS n FROM deals d WHERE ${where[0]} ${user.role === 'creator' ? `AND d.status <> 'draft'` : ''} GROUP BY status`,
      [params[0]],
    );
    const counts: Record<string, number> = {};
    for (const [group, statuses] of Object.entries(DEAL_LIST_GROUPS)) {
      counts[group] = countRows.filter((c) => (statuses as readonly string[]).includes(c.status)).reduce((a, c) => a + c.n, 0);
    }
    return { items, nextCursor: rows.length > q.limit ? q.cursor + q.limit : null, counts };
  });

  app.get('/deals/:id', async (req) => {
    const { id } = idParam.parse(req.params);
    requireUser(req);
    await loadDealForUser(ctx.db.sql, id, req.user!); // authorise before side effects
    await expireIfNeeded(ctx, id);
    return detail(id, req);
  });

  app.get('/deals/:id/activity', async (req) => {
    const user = requireUser(req);
    const { id } = idParam.parse(req.params);
    await loadDealForUser(ctx.db.sql, id, user);
    const rows = await ctx.db.sql.many<{ id: string; type: string; actor_role: string; description: string; from_status: string | null; to_status: string | null; created_at: Date }>(
      `SELECT * FROM deal_activity_events WHERE deal_id=$1 ORDER BY created_at DESC LIMIT 200`,
      [id],
    );
    return rows.map((r) => ({ id: r.id, type: r.type, actorRole: r.actor_role, description: r.description, fromStatus: r.from_status, toStatus: r.to_status, createdAt: iso(r.created_at) }));
  });

  // ---------- Offers ----------
  /** Server-side quote preview for the offer builder (no fee maths on the client). */
  app.post('/offers/quote', async (req) => {
    const user = requireRole(req, 'business', 'creator');
    const body = z.object({ creatorId: z.string().uuid().optional(), dealId: z.string().uuid().optional(), price: z.number().int().positive() }).parse(req.body);
    let businessId = user.businessId;
    let creatorId = body.creatorId ?? user.creatorId;
    if (body.dealId) {
      const { deal } = await loadDealForUser(ctx.db.sql, body.dealId, user);
      businessId = deal.business_id;
      creatorId = deal.creator_id;
    }
    if (!businessId || !creatorId) {
      // Creator viewing before a deal exists: no business-specific promotion.
      return calculateQuote(body.price, await getFeeSettings(ctx.db.sql));
    }
    return quoteFor(ctx.db.sql, { id: body.dealId ?? '00000000-0000-0000-0000-000000000000', business_id: businessId, creator_id: creatorId }, body.price);
  });

  app.post('/offers', { config: { rateLimit: { max: 30 * app.ctx.cfg.ROUTE_RATE_LIMIT_SCALE, timeWindow: '1 minute' } } }, async (req, reply) => {
    const user = requireRole(req, 'business');
    const input = parse(createOfferSchema, req.body);
    const deal = await createOffer(ctx, user, input);
    return reply.status(201).send(await detail(deal.id, req));
  });

  app.post('/deals/:id/send', async (req) => {
    const user = requireRole(req, 'business');
    const { id } = idParam.parse(req.params);
    const body = z.object({ terms: offerTermsSchema, message: z.string().max(1000).nullish() }).parse(req.body);
    await sendDraft(ctx, user, id, body.terms, body.message);
    return detail(id, req);
  });

  app.post('/deals/:id/counter', { config: { rateLimit: { max: 30 * app.ctx.cfg.ROUTE_RATE_LIMIT_SCALE, timeWindow: '1 minute' } } }, async (req) => {
    const user = requireRole(req, 'business', 'creator');
    const { id } = idParam.parse(req.params);
    await counterOffer(ctx, user, id, parse(counterOfferSchema, req.body));
    return detail(id, req);
  });

  app.post('/deals/:id/accept', { config: { rateLimit: { max: 30 * app.ctx.cfg.ROUTE_RATE_LIMIT_SCALE, timeWindow: '1 minute' } } }, async (req) => {
    const user = requireRole(req, 'business', 'creator');
    const { id } = idParam.parse(req.params);
    const { offerVersionId } = parse(respondOfferSchema, req.body);
    await acceptOffer(ctx, user, id, offerVersionId);
    return detail(id, req);
  });

  app.post('/deals/:id/decline', async (req) => {
    const user = requireRole(req, 'business', 'creator');
    const { id } = idParam.parse(req.params);
    const { offerVersionId, reason } = parse(respondOfferSchema, req.body);
    await declineOffer(ctx, user, id, offerVersionId, reason);
    return detail(id, req);
  });

  app.post('/deals/:id/cancel', async (req) => {
    const user = requireRole(req, 'business', 'creator');
    const { id } = idParam.parse(req.params);
    const { reason } = parse(cancelDealSchema, req.body);
    await cancelDeal(ctx, user, id, reason);
    return detail(id, req);
  });

  // ---------- Checkout ----------
  app.get('/deals/:id/checkout', async (req) => {
    const user = requireRole(req, 'business');
    const { id } = idParam.parse(req.params);
    return checkoutQuote(ctx, user, id);
  });

  app.post('/deals/:id/checkout', { config: { rateLimit: { max: 20 * app.ctx.cfg.ROUTE_RATE_LIMIT_SCALE, timeWindow: '1 minute' } } }, async (req) => {
    const user = requireRole(req, 'business');
    const { id } = idParam.parse(req.params);
    const input = parse(checkoutSessionSchema, req.body);
    return createCheckoutSession(ctx, user, id, input);
  });

  /** Polled by the app after returning from hosted checkout. Never confirms payment from the redirect alone. */
  app.get('/payments/:id', async (req) => {
    const user = requireUser(req);
    const { id } = idParam.parse(req.params);
    return reconcilePayment(ctx, user, id, 'reconciliation');
  });

  app.post('/payments/:id/return', async (req) => {
    const user = requireUser(req);
    const { id } = idParam.parse(req.params);
    return reconcilePayment(ctx, user, id, 'client_return');
  });

  // ---------- Delivery ----------
  app.post('/deals/:id/start', async (req) => {
    const { id } = idParam.parse(req.params);
    await startWork(ctx, requireRole(req, 'creator'), id);
    return detail(id, req);
  });

  app.post('/deals/:id/submissions', async (req) => {
    const { id } = idParam.parse(req.params);
    await submitContent(ctx, requireRole(req, 'creator'), id, parse(contentSubmissionSchema, req.body));
    return detail(id, req);
  });

  // Runs the automatic checks without submitting, so the creator can fix things first.
  app.post('/deals/:id/submissions/precheck', async (req) => {
    const { id } = idParam.parse(req.params);
    const body = parse(contentSubmissionSchema.pick({ caption: true, platform: true, durationSeconds: true }), req.body);
    return precheckContent(ctx, requireRole(req, 'creator'), id, body);
  });

  app.post('/deals/:id/cash-out', async (req) => {
    const { id } = idParam.parse(req.params);
    await creatorCashOut(ctx, requireRole(req, 'creator'), id, req.ip);
    return detail(id, req);
  });

  app.post('/deals/:id/review', async (req) => {
    const { id } = idParam.parse(req.params);
    await reviewContent(ctx, requireRole(req, 'business'), id, parse(reviewDecisionSchema, req.body));
    return detail(id, req);
  });

  app.post('/deals/:id/post-links', async (req) => {
    const { id } = idParam.parse(req.params);
    await submitPostLink(ctx, requireRole(req, 'creator'), id, parse(postLinkSchema, req.body));
    return detail(id, req);
  });

  app.post('/deals/:id/post-links/review', async (req) => {
    const { id } = idParam.parse(req.params);
    await reviewPostLink(ctx, requireRole(req, 'business'), id, parse(postConfirmSchema, req.body));
    return detail(id, req);
  });

  app.post('/deals/:id/metrics', async (req) => {
    const { id } = idParam.parse(req.params);
    await addMetrics(ctx, requireRole(req, 'creator'), id, parse(metricsSnapshotSchema, req.body));
    return detail(id, req);
  });

  app.post('/deals/:id/disputes', { config: { rateLimit: { max: 10 * app.ctx.cfg.ROUTE_RATE_LIMIT_SCALE, timeWindow: '1 minute' } } }, async (req) => {
    const { id } = idParam.parse(req.params);
    await openDispute(ctx, requireRole(req, 'business', 'creator'), id, parse(disputeSchema, req.body));
    return detail(id, req);
  });

  app.post('/deals/:id/rating', async (req) => {
    const { id } = idParam.parse(req.params);
    await rateDeal(ctx, requireRole(req, 'business', 'creator'), id, parse(ratingSchema, req.body));
    return detail(id, req);
  });
}
