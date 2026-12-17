import {
  statusExplanationFor,
  DEAL_STATUS_LABELS,
  DELIVERABLE_LABELS,
  PLATFORM_LABELS,
  availableActions,
  buildReviewChecklist,
  calculateQuote,
  nextDealStatus,
  nextStepLabel,
  timelineFor,
  type DealAction,
  type DealActor,
  type DealDetailDTO,
  type DealStatus,
  type DealSummaryDTO,
  type FeeQuote,
  type OfferTerms,
  type OfferVersionDTO,
  type AutomatedCheckReport,
  type PostLinkCheck,
} from '@cm/shared';
import type { AppContext, AuthUser } from '../context';
import type { Sql } from '../db';
import { notFound } from '../lib/errors';
import { initials, iso, maskReference } from '../lib/format';
import { getFeeSettings, getSetting } from './settings';
import { dealPromotion } from './promotions';
import { fileUrl, PRIVATE_TTL } from './uploads';

export interface DealRow {
  id: string;
  reference: string;
  business_id: string;
  creator_id: string;
  campaign_id: string | null;
  status: DealStatus;
  previous_status: DealStatus | null;
  delivery_mode: 'posted' | 'ugc_only';
  agreed_offer_version_id: string | null;
  agreed_terms: OfferTerms | null;
  agreed_price: number | null;
  agreed_at: Date | null;
  revisions_included: number;
  revisions_used: number;
  funded_at: Date | null;
  deadline_at: Date | null;
  review_due_at: Date | null;
  completed_at: Date | null;
  payout_available_at: Date | null;
  is_demo: boolean;
  created_at: Date;
  updated_at: Date;
}

export interface Actor {
  userId: string | null;
  role: DealActor;
}

export function actorFor(user: AuthUser, deal: Pick<DealRow, 'business_id' | 'creator_id'>): Actor {
  // Staff reach customer deal routes only with a current authenticator sign-in. Without it
  // they are treated like any other non-party (404). The console uses the audited /admin routes.
  if ((user.role === 'admin' || user.role === 'support') && user.mfa) return { userId: user.id, role: 'admin' };
  if (user.businessId && user.businessId === deal.business_id) return { userId: user.id, role: 'business' };
  if (user.creatorId && user.creatorId === deal.creator_id) return { userId: user.id, role: 'creator' };
  throw notFound('Deal');
}

/**
 * Loads a deal and checks the viewer may see it. Returns 404 (not 403) for other users'
 * deals so private deal IDs cannot be probed.
 */
export async function loadDealForUser(sql: Sql, dealId: string, user: AuthUser, forUpdate = false): Promise<{ deal: DealRow; actor: Actor }> {
  const deal = await sql.maybe<DealRow>(`SELECT * FROM deals WHERE id=$1 ${forUpdate ? 'FOR UPDATE' : ''}`, [dealId]);
  if (!deal) throw notFound('Deal');
  return { deal, actor: actorFor(user, deal) };
}

export async function lockDeal(sql: Sql, dealId: string): Promise<DealRow> {
  const deal = await sql.maybe<DealRow>(`SELECT * FROM deals WHERE id=$1 FOR UPDATE`, [dealId]);
  if (!deal) throw notFound('Deal');
  return deal;
}

/**
 * The ONLY function that changes deals.status. Validates through the shared state machine,
 * writes the activity log and a system message to the deal conversation.
 */
export async function transitionDeal(
  sql: Sql,
  deal: DealRow,
  action: DealAction,
  actor: Actor,
  opts: { description: string; target?: DealStatus; metadata?: Record<string, unknown>; extraSet?: Record<string, unknown> } = {
    description: '',
  },
): Promise<DealRow> {
  const to = nextDealStatus(deal.status, action, actor.role, { target: opts.target, previousStatus: deal.previous_status });
  const sets = ['status=$2'];
  const params: unknown[] = [deal.id, to];
  const freezing = to === 'on_hold' || to === 'disputed';
  if (freezing) {
    params.push(deal.status);
    sets.push(`previous_status=$${params.length}`);
  } else if (deal.status === 'on_hold' || deal.status === 'disputed') {
    sets.push('previous_status=NULL');
  }
  for (const [k, v] of Object.entries(opts.extraSet ?? {})) {
    params.push(v);
    sets.push(`${k}=$${params.length}`);
  }
  const updated = await sql.one<DealRow>(`UPDATE deals SET ${sets.join(', ')} WHERE id=$1 RETURNING *`, params);
  await logActivity(sql, deal.id, actor, action, opts.description || DEAL_STATUS_LABELS[to], deal.status, to, opts.metadata);
  await systemMessage(sql, deal.id, opts.description || `Status changed to ${DEAL_STATUS_LABELS[to]}`);
  return updated;
}

export async function logActivity(
  sql: Sql,
  dealId: string,
  actor: Actor,
  type: string,
  description: string,
  from: DealStatus | null = null,
  to: DealStatus | null = null,
  metadata: Record<string, unknown> = {},
) {
  await sql.exec(
    `INSERT INTO deal_activity_events (deal_id, actor_user_id, actor_role, type, from_status, to_status, description, metadata)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [dealId, actor.userId, actor.role, type, from, to, description, metadata],
  );
}

export async function systemMessage(sql: Sql, dealId: string, body: string) {
  const conv = await sql.maybe<{ id: string }>(`SELECT id FROM conversations WHERE deal_id=$1`, [dealId]);
  if (!conv) return;
  await sql.exec(`INSERT INTO messages (conversation_id, sender_role, kind, body) VALUES ($1,'system','system',$2)`, [conv.id, body]);
  await sql.exec(`UPDATE conversations SET last_message_at=now() WHERE id=$1`, [conv.id]);
}

/** Party user ids for notifications. */
export async function dealParties(sql: Sql, deal: Pick<DealRow, 'business_id' | 'creator_id'>) {
  return sql.one<{ business_user_id: string; creator_user_id: string; business_name: string; creator_name: string }>(
    `SELECT b.owner_user_id AS business_user_id, c.user_id AS creator_user_id, b.business_name, c.display_name AS creator_name
       FROM business_profiles b, creator_profiles c WHERE b.id=$1 AND c.id=$2`,
    [deal.business_id, deal.creator_id],
  );
}

export function deliverableSummary(t: Pick<OfferTerms, 'quantity' | 'deliverableType' | 'platform'>): string {
  return `${t.quantity} × ${DELIVERABLE_LABELS[t.deliverableType]} · ${PLATFORM_LABELS[t.platform]}`;
}

interface ActiveVersionRow {
  id: string;
  version: number;
  sender_role: 'business' | 'creator';
  status: string;
  terms: OfferTerms;
  message: string | null;
  expires_at: Date;
  created_at: Date;
  price: number;
}

/** Whose turn it is in negotiation (the counterparty of the active version's sender). */
function pendingOn(deal: DealRow, active: ActiveVersionRow | null): 'business' | 'creator' | null {
  if (deal.status === 'offer_sent' || deal.status === 'counter_offered') {
    if (!active) return null;
    return active.sender_role === 'business' ? 'creator' : 'business';
  }
  const businessTurn: DealStatus[] = ['accepted_pending_payment', 'business_review', 'live_post_submitted'];
  const creatorTurn: DealStatus[] = ['payment_funded', 'in_progress', 'changes_requested', 'awaiting_live_post'];
  if (businessTurn.includes(deal.status)) return 'business';
  if (creatorTurn.includes(deal.status)) return 'creator';
  return null;
}

export async function summaryRows(sql: Sql, where: string, params: unknown[], limit: number, offset: number) {
  return sql.many<
    DealRow & {
      business_name: string;
      business_logo: string | null;
      business_verified: boolean;
      creator_name: string;
      creator_avatar: string | null;
      creator_verified: boolean;
      av_id: string | null;
      av_sender_role: 'business' | 'creator' | null;
      av_terms: OfferTerms | null;
      av_price: number | null;
      av_expires_at: Date | null;
    }
  >(
    `SELECT d.*, b.business_name, b.logo_upload_id AS business_logo, (b.verification_status='verified' AND NOT b.is_demo) AS business_verified,
            c.display_name AS creator_name, c.avatar_upload_id AS creator_avatar, (c.profile_verified_at IS NOT NULL AND NOT c.is_demo) AS creator_verified,
            av.id AS av_id, av.sender_role AS av_sender_role, av.terms AS av_terms, av.price AS av_price, av.expires_at AS av_expires_at
       FROM deals d
       JOIN business_profiles b ON b.id = d.business_id
       JOIN creator_profiles c ON c.id = d.creator_id
       LEFT JOIN LATERAL (
         SELECT * FROM offer_versions ov WHERE ov.deal_id = d.id ORDER BY ov.version DESC LIMIT 1
       ) av ON true
      WHERE ${where}
      ORDER BY d.updated_at DESC
      LIMIT ${limit} OFFSET ${offset}`,
    params,
  );
}

export async function toSummary(
  ctx: AppContext,
  row: Awaited<ReturnType<typeof summaryRows>>[number],
  viewer: 'business' | 'creator' | 'admin',
): Promise<DealSummaryDTO> {
  const terms = row.agreed_terms ?? row.av_terms;
  const active =
    row.av_id && (row.status === 'offer_sent' || row.status === 'counter_offered')
      ? ({ sender_role: row.av_sender_role } as ActiveVersionRow)
      : null;
  const pending = pendingOn(row, active);
  const asBusiness = viewer !== 'creator';
  const counterpart = asBusiness
    ? { id: row.creator_id, name: row.creator_name, avatarUrl: fileUrl(ctx, row.creator_avatar), initials: initials(row.creator_name), verified: row.creator_verified }
    : { id: row.business_id, name: row.business_name, avatarUrl: fileUrl(ctx, row.business_logo), initials: initials(row.business_name), verified: row.business_verified };
  const viewerParty = viewer === 'creator' ? 'creator' : 'business';
  return {
    id: row.id,
    reference: row.reference,
    status: row.status,
    statusLabel: DEAL_STATUS_LABELS[row.status],
    nextStep: nextStepLabel(row.status, viewerParty, pending),
    needsMyAction: viewer !== 'admin' && pending === viewerParty,
    counterpart,
    deliverableSummary: terms ? deliverableSummary(terms) : '—',
    price: row.agreed_price ?? row.av_price ?? 0,
    deliveryMode: row.delivery_mode,
    deadlineAt: iso(row.deadline_at),
    updatedAt: iso(row.updated_at)!,
    pendingOnRole: pending,
    isDemo: row.is_demo,
    ...(viewer === 'admin'
      ? { business: { id: row.business_id, name: row.business_name, avatarUrl: fileUrl(ctx, row.business_logo), initials: initials(row.business_name), verified: row.business_verified } }
      : {}),
  };
}

/** Role-appropriate quote for a price on this deal (server-side calculation only). */
export async function quoteFor(sql: Sql, deal: Pick<DealRow, 'id' | 'business_id' | 'creator_id'>, price: number): Promise<FeeQuote> {
  const settings = await getFeeSettings(sql);
  const promo = await dealPromotion(sql, deal.business_id, deal.creator_id, deal.id);
  return calculateQuote(price, settings, promo);
}

export async function buildDealDetail(ctx: AppContext, sql: Sql, dealId: string, user: AuthUser): Promise<DealDetailDTO> {
  const { deal, actor } = await loadDealForUser(sql, dealId, user);
  const viewer = actor.role === 'admin' ? 'admin' : (actor.role as 'business' | 'creator');
  const [row] = await summaryRows(sql, 'd.id = $1', [deal.id], 1, 0);
  const summary = await toSummary(ctx, row!, viewer);

  const versions = await sql.many<ActiveVersionRow>(`SELECT * FROM offer_versions WHERE deal_id=$1 ORDER BY version DESC`, [deal.id]);
  const succeededPayment = await sql.maybe<{ quote: FeeQuote }>(
    `SELECT fc.quote FROM payments p JOIN fee_calculations fc ON fc.id = p.fee_calculation_id
      WHERE p.deal_id=$1 AND p.status IN ('succeeded','partially_refunded','refunded') LIMIT 1`,
    [deal.id],
  );
  const versionDtos: OfferVersionDTO[] = [];
  for (const v of versions) {
    versionDtos.push({
      id: v.id,
      version: v.version,
      senderRole: v.sender_role,
      status: v.status as OfferVersionDTO['status'],
      terms: v.terms,
      message: v.message,
      expiresAt: iso(v.expires_at)!,
      createdAt: iso(v.created_at)!,
      quote: await quoteFor(sql, deal, v.price),
    });
  }
  const activeOffer = versionDtos.find((v) => v.status === 'active') ?? null;
  const terms = deal.agreed_terms ?? versionDtos[0]?.terms ?? null;
  // Once paid, the quote is the immutable snapshot used for the payment.
  const quote = succeededPayment?.quote ?? (deal.agreed_price ? await quoteFor(sql, deal, deal.agreed_price) : activeOffer?.quote ?? null);

  const submissions = await sql.many<{
    id: string; version: number; caption: string | null; platform: string; note: string | null; duration_seconds: number | null; status: string; created_at: Date;
    automated_check: AutomatedCheckReport | null; ai_advisory: { summary: string; notes: { topic: string; note: string }[] } | null; ai_advisory_status: string;
  }>(`SELECT * FROM deal_content_submissions WHERE deal_id=$1 ORDER BY version DESC`, [deal.id]);
  const files = await sql.many<{ submission_id: string; id: string; storage_key: string; mime_type: string; file_name: string; size_bytes: number; upload_id: string; status: string }>(
    `SELECT f.submission_id, u.id, u.storage_key, u.mime_type, u.file_name, u.size_bytes, u.id AS upload_id, u.status
       FROM deal_content_files f JOIN uploads u ON u.id = f.upload_id
      WHERE f.submission_id = ANY($1::uuid[]) ORDER BY f.position`,
    [submissions.map((s) => s.id)],
  );
  const reviews = await sql.many<{
    id: string; submission_id: string; reviewer_role: 'business' | 'admin'; decision: string; checklist: Record<string, boolean>; failed_items: string[]; comment: string | null; timestamp_seconds: number | null; created_at: Date;
  }>(`SELECT * FROM deal_reviews WHERE deal_id=$1 ORDER BY created_at`, [deal.id]);

  const posts = await sql.many<{ id: string; url: string; platform: string; status: string; evidence_upload_ids: string[]; review_comment: string | null; posted_at: Date | null; created_at: Date; link_check: PostLinkCheck | null }>(
    `SELECT * FROM deal_post_links WHERE deal_id=$1 ORDER BY created_at DESC`,
    [deal.id],
  );
  const metrics = await sql.many<{
    id: string; views: number | null; likes: number | null; comments: number | null; saves: number | null; shares: number | null; promo_code_uses: number | null; link_clicks: number | null; source: string; evidence_upload_ids: string[]; captured_at: Date; created_at: Date;
  }>(`SELECT * FROM deal_metrics_snapshots WHERE deal_id=$1 ORDER BY captured_at DESC`, [deal.id]);

  const payment = await sql.maybe<{ id: string; status: string; provider_status: string | null; provider: string; amount: number; currency: string; created_at: Date; updated_at: Date }>(
    `SELECT * FROM payments WHERE deal_id=$1 ORDER BY (status IN ('succeeded','partially_refunded','refunded')) DESC, created_at DESC LIMIT 1`,
    [deal.id],
  );
  const refunded = payment
    ? await sql.one<{ total: number }>(`SELECT COALESCE(SUM(amount),0)::bigint AS total FROM refunds WHERE payment_id=$1 AND status='succeeded'`, [payment.id])
    : { total: 0 };
  const payout = await sql.maybe<{ id: string; status: string; amount: number; currency: string; provider_reference: string | null; failure_reason: string | null; created_at: Date; updated_at: Date }>(
    `SELECT * FROM payouts WHERE deal_id=$1 ORDER BY created_at DESC LIMIT 1`,
    [deal.id],
  );
  const dispute = await sql.maybe<{ id: string; status: string; reason: string; description: string; opened_by_role: string; outcome: string | null; resolution: string | null; created_at: Date; resolved_at: Date | null }>(
    `SELECT * FROM disputes WHERE deal_id=$1 ORDER BY created_at DESC LIMIT 1`,
    [deal.id],
  );
  const conv = await sql.one<{ id: string }>(`SELECT id FROM conversations WHERE deal_id=$1`, [deal.id]);
  const myRating =
    viewer === 'admin'
      ? null
      : await sql.maybe<{ stars: number; comment: string | null }>(`SELECT stars, comment FROM deal_ratings WHERE deal_id=$1 AND rater_role=$2`, [deal.id, viewer]);

  const parties = await sql.one<{ b_name: string; b_logo: string | null; b_verified: boolean; c_name: string; c_avatar: string | null; c_verified: boolean }>(
    `SELECT b.business_name AS b_name, b.logo_upload_id AS b_logo, (b.verification_status='verified' AND NOT b.is_demo) AS b_verified,
            c.display_name AS c_name, c.avatar_upload_id AS c_avatar, (c.profile_verified_at IS NOT NULL AND NOT c.is_demo) AS c_verified
       FROM business_profiles b, creator_profiles c WHERE b.id=$1 AND c.id=$2`,
    [deal.business_id, deal.creator_id],
  );

  const quoteForViewer =
    quote && viewer === 'creator'
      ? // Creators see their payout; business-side fee lines are not theirs to see in detail.
        { ...quote, businessFeeGross: 0, businessFeeDiscount: 0, businessFee: 0, tax: null, businessTotal: quote.dealPrice }
      : quote;

  return {
    ...summary,
    viewerRole: viewer,
    statusExplanation: statusExplanationFor(deal.status, viewer),
    business: { id: deal.business_id, name: parties.b_name, avatarUrl: fileUrl(ctx, parties.b_logo), initials: initials(parties.b_name), verified: parties.b_verified },
    creator: { id: deal.creator_id, name: parties.c_name, avatarUrl: fileUrl(ctx, parties.c_avatar), initials: initials(parties.c_name), verified: parties.c_verified },
    activeOffer: activeOffer && viewer === 'creator' ? { ...activeOffer, quote: creatorView(activeOffer.quote) } : activeOffer,
    agreedTerms: deal.agreed_terms,
    offerVersions: viewer === 'creator' ? versionDtos.map((v) => ({ ...v, quote: creatorView(v.quote) })) : versionDtos,
    quote: quoteForViewer,
    timeline: timelineFor(deal.status, deal.delivery_mode, deal.previous_status),
    checklist: terms ? buildReviewChecklist(terms) : [],
    revisionsIncluded: deal.revisions_included,
    revisionsUsed: deal.revisions_used,
    submissions: submissions.map((s) => ({
      id: s.id,
      version: s.version,
      caption: s.caption,
      platform: s.platform as never,
      note: s.note,
      durationSeconds: s.duration_seconds,
      status: s.status as never,
      automatedCheck: s.automated_check,
      aiAdvisory:
        viewer === 'creator'
          ? null
          : { status: s.ai_advisory_status as never, summary: s.ai_advisory?.summary ?? null, notes: s.ai_advisory?.notes ?? [] },
      createdAt: iso(s.created_at)!,
      files: files
        .filter((f) => f.submission_id === s.id)
        .map((f) => ({ id: f.id, url: fileUrl(ctx, f.upload_id, f.status, PRIVATE_TTL), mimeType: f.mime_type, fileName: f.file_name, sizeBytes: f.size_bytes })),
      reviews: reviews
        .filter((r) => r.submission_id === s.id)
        .map((r) => ({
          id: r.id,
          reviewerRole: r.reviewer_role,
          decision: r.decision,
          checklist: r.checklist,
          failedItems: r.failed_items,
          comment: r.comment,
          timestampSeconds: r.timestamp_seconds,
          createdAt: iso(r.created_at)!,
        })),
    })),
    postLinks: posts.map((p) => ({
      id: p.id,
      url: p.url,
      platform: p.platform as never,
      status: p.status as never,
      linkCheck: p.link_check,
      evidence: p.evidence_upload_ids.map((id) => ({ id, url: fileUrl(ctx, id, undefined, PRIVATE_TTL) })),
      comment: p.review_comment,
      postedAt: iso(p.posted_at),
      createdAt: iso(p.created_at)!,
    })),
    metrics: metrics.map((m) => ({
      id: m.id,
      views: m.views,
      likes: m.likes,
      comments: m.comments,
      saves: m.saves,
      shares: m.shares,
      promoCodeUses: m.promo_code_uses,
      linkClicks: m.link_clicks,
      source: m.source as never,
      capturedAt: iso(m.captured_at)!,
      createdAt: iso(m.created_at)!,
      hasEvidence: m.evidence_upload_ids.length > 0,
    })),
    payment: payment
      ? {
          id: payment.id,
          status: payment.status as never,
          providerStatus: payment.provider_status,
          provider: payment.provider,
          amount: viewer === 'creator' ? quote?.dealPrice ?? payment.amount : payment.amount,
          currency: payment.currency,
          createdAt: iso(payment.created_at)!,
          updatedAt: iso(payment.updated_at)!,
          refundedAmount: refunded.total,
        }
      : null,
    payout: payout
      ? {
          id: payout.id,
          status: payout.status as never,
          amount: payout.amount,
          currency: payout.currency,
          providerReferenceMasked: maskReference(payout.provider_reference),
          failureReason: payout.failure_reason,
          createdAt: iso(payout.created_at)!,
          updatedAt: iso(payout.updated_at)!,
        }
      : null,
    dispute: dispute
      ? {
          id: dispute.id,
          status: dispute.status as never,
          reason: dispute.reason as never,
          description: dispute.description,
          openedByRole: dispute.opened_by_role as never,
          outcome: dispute.outcome as never,
          resolution: dispute.resolution,
          createdAt: iso(dispute.created_at)!,
          resolvedAt: iso(dispute.resolved_at),
        }
      : null,
    availableActions: availableActions(deal.status, actor.role),
    conversationId: conv.id,
    myRating,
    canRate: viewer !== 'admin' && deal.status === 'completed' && !myRating,
    fundedAt: iso(deal.funded_at),
    payoutAvailableAt: deal.status === 'payout_pending' ? iso(deal.payout_available_at) : null,
    canCashOut:
      viewer === 'creator' &&
      deal.status === 'payout_pending' &&
      !!deal.payout_available_at &&
      deal.payout_available_at.getTime() <= Date.now() &&
      (await getSetting(sql, 'payout_release')).creatorCashOut,
  };
}

function creatorView(q: FeeQuote): FeeQuote {
  return { ...q, businessFeeGross: 0, businessFeeDiscount: 0, businessFee: 0, tax: null, businessTotal: q.dealPrice };
}
