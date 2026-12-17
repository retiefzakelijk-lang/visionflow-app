import {
  OfferRuleError,
  assertCanRespond,
  buildReviewChecklist,
  counterparty,
  formatAED,
  isDealPriceAllowed,
  isExpired,
  type OfferTerms,
  type OfferVersionStatus,
} from '@cm/shared';
import type { AppContext, AuthUser } from '../context';
import type { Sql } from '../db';
import { audit } from '../lib/audit';
import { track } from '../lib/analytics';
import { AppError, badRequest, conflict, forbidden, notFound } from '../lib/errors';
import { notify } from './notifications';
import {
  actorFor,
  dealParties,
  deliverableSummary,
  lockDeal,
  transitionDeal,
  type Actor,
  type DealRow,
} from './deals';
import { getFeatureFlags, getFeeSettings, getSetting } from './settings';
import { assertOwnedUploads } from './uploads';

export interface OfferVersionRow {
  id: string;
  offer_id: string;
  deal_id: string;
  version: number;
  sender_user_id: string;
  sender_role: 'business' | 'creator';
  terms: OfferTerms;
  price: number;
  message: string | null;
  status: OfferVersionStatus;
  expires_at: Date;
  created_at: Date;
}

/** Users must be active (not restricted/suspended) and verified to negotiate or pay. */
export function assertCanTransact(user: AuthUser) {
  if (user.status !== 'active') throw forbidden('Your account is restricted. Contact support for help.');
  if (!user.emailVerified) throw new AppError(403, 'EMAIL_NOT_VERIFIED', 'Verify your email address to continue');
}

async function validateTerms(sql: Sql, terms: OfferTerms, creatorId: string, senderUserId: string) {
  const fees = await getFeeSettings(sql);
  if (!isDealPriceAllowed(terms.price, fees)) {
    throw badRequest(`Price must be between ${formatAED(fees.minDealPrice, { compact: true })} and ${formatAED(fees.maxDealPrice, { compact: true })}`, {
      'terms.price': 'Outside the allowed range',
    });
  }
  if (terms.packageId) {
    const pkg = await sql.maybe<{ price: number }>(
      `SELECT price FROM creator_packages WHERE id=$1 AND creator_id=$2 AND archived_at IS NULL`,
      [terms.packageId, creatorId],
    );
    if (!pkg) throw badRequest('The selected package is no longer available', { 'terms.packageId': 'Not available' });
    const flags = await getFeatureFlags(sql);
    if (flags.negotiation === false && pkg.price !== terms.price) {
      throw badRequest('Price negotiation is currently disabled; use the package price', { 'terms.price': 'Must equal package price' });
    }
  }
  if (terms.brandAssetUploadIds.length) {
    await assertOwnedUploads(sql, terms.brandAssetUploadIds, senderUserId, ['brand_asset']);
  }
}

async function expiryDate(sql: Sql) {
  const wf = await getSetting(sql, 'review_workflow');
  return new Date(Date.now() + wf.offerExpiryHours * 3600_000);
}

async function insertVersion(
  sql: Sql,
  deal: DealRow,
  offerId: string,
  version: number,
  actor: Actor,
  terms: OfferTerms,
  message: string | null,
) {
  const v = await sql.one<OfferVersionRow>(
    `INSERT INTO offer_versions (offer_id, deal_id, version, sender_user_id, sender_role, terms, price, message, status, expires_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'active',$9) RETURNING *`,
    [offerId, deal.id, version, actor.userId, actor.role, terms, terms.price, message, await expiryDate(sql)],
  );
  const conv = await sql.one<{ id: string }>(`SELECT id FROM conversations WHERE deal_id=$1`, [deal.id]);
  await sql.exec(
    `INSERT INTO messages (conversation_id, sender_user_id, sender_role, kind, body, offer_version_id) VALUES ($1,$2,$3,'offer',$4,$5)`,
    [conv.id, actor.userId, actor.role, message ?? `${version === 1 ? 'Offer' : 'Counter-offer'}: ${deliverableSummary(terms)} for ${formatAED(terms.price, { compact: true })}`, v.id],
  );
  await sql.exec(`UPDATE conversations SET last_message_at=now() WHERE id=$1`, [conv.id]);
  return v;
}

async function createDealShell(
  sql: Sql,
  input: { businessId: string; creatorId: string; createdBy: string; terms: OfferTerms; campaignId?: string | null; applicationId?: string | null; draft: boolean; isDemo?: boolean },
) {
  const deal = await sql.one<DealRow>(
    `INSERT INTO deals (business_id, creator_id, campaign_id, application_id, status, delivery_mode, revisions_included, created_by, draft_terms, is_demo)
     VALUES ($1,$2,$3,$4,'draft',$5,$6,$7,$8,$9) RETURNING *`,
    [input.businessId, input.creatorId, input.campaignId ?? null, input.applicationId ?? null, input.terms.deliveryMode, input.terms.revisionsIncluded, input.createdBy, input.draft ? input.terms : null, input.isDemo ?? false],
  );
  const offer = await sql.one<{ id: string }>(`INSERT INTO offers (deal_id) VALUES ($1) RETURNING id`, [deal.id]);
  await sql.exec(`INSERT INTO conversations (deal_id, business_id, creator_id) VALUES ($1,$2,$3)`, [deal.id, input.businessId, input.creatorId]);
  return { deal, offerId: offer.id };
}

async function assertNotBlocked(sql: Sql, a: string, b: string) {
  const blocked = await sql.maybe(
    `SELECT 1 FROM user_blocks WHERE (blocker_user_id=$1 AND blocked_user_id=$2) OR (blocker_user_id=$2 AND blocked_user_id=$1)`,
    [a, b],
  );
  if (blocked) throw forbidden('You cannot send offers to this account');
}

/** Business sends (or drafts) an offer to a creator. Never charges anything. */
export async function createOffer(
  ctx: AppContext,
  user: AuthUser,
  input: { creatorId: string; terms: OfferTerms; message?: string | null; asDraft: boolean },
) {
  if (user.role !== 'business' || !user.businessId) throw forbidden('Only businesses can send offers');
  assertCanTransact(user);
  return ctx.db.tx(async (sql) => {
    const biz = await sql.one<{ status: string }>(`SELECT status FROM business_profiles WHERE id=$1`, [user.businessId]);
    if (biz.status === 'suspended' || biz.status === 'restricted') throw forbidden('Your business account is restricted');
    const compliance = await getSetting(sql, 'compliance');
    if (compliance.requirePhoneVerification) {
      const u = await sql.one<{ phone_verified_at: Date | null }>(`SELECT phone_verified_at FROM users WHERE id=$1`, [user.id]);
      if (!u.phone_verified_at) throw new AppError(403, 'PHONE_VERIFICATION_REQUIRED', 'Verify your mobile number before sending offers.');
    }
    if (compliance.requireLicenceBeforeOffers) {
      const l = await sql.one<{ legal_submitted_at: Date | null }>(`SELECT legal_submitted_at FROM business_profiles WHERE id=$1`, [user.businessId]);
      if (!l.legal_submitted_at) throw new AppError(403, 'LICENCE_REQUIRED', 'Upload your trade licence before sending offers. Our team then verifies it.');
    }
    if (compliance.requireBusinessReviewBeforeOffers && biz.status !== 'active') {
      throw new AppError(403, 'BUSINESS_REVIEW_PENDING', 'Your business profile must be approved before sending offers');
    }
    const creator = await sql.maybe<{ id: string; user_id: string; profile_status: string; display_name: string; is_demo: boolean }>(
      `SELECT id, user_id, profile_status, display_name, is_demo FROM creator_profiles WHERE id=$1`,
      [input.creatorId],
    );
    if (!creator || creator.profile_status !== 'active') throw notFound('Creator');
    await assertNotBlocked(sql, user.id, creator.user_id);
    await validateTerms(sql, input.terms, creator.id, user.id);

    const { deal, offerId } = await createDealShell(sql, {
      businessId: user.businessId!,
      creatorId: creator.id,
      createdBy: user.id,
      terms: input.terms,
      draft: input.asDraft,
      isDemo: creator.is_demo,
    });
    const actor: Actor = { userId: user.id, role: 'business' };
    if (input.asDraft) {
      await track(sql, ctx.cfg.ANALYTICS_HASH_SECRET, 'offer_created', user.id, { draft: true });
      return deal;
    }
    await insertVersion(sql, deal, offerId, 1, actor, input.terms, input.message ?? null);
    const sent = await transitionDeal(sql, deal, 'send_offer', actor, { description: 'Offer sent' });
    const parties = await dealParties(sql, deal);
    await notify(ctx, sql, creator.user_id, 'offer_new', { counterpart: parties.business_name, deliverable: deliverableSummary(input.terms), reference: deal.reference }, deal.id);
    await track(sql, ctx.cfg.ANALYTICS_HASH_SECRET, 'offer_sent', user.id, { price: input.terms.price });
    return sent;
  });
}

/** Sends a previously saved draft (optionally with edited terms). */
export async function sendDraft(ctx: AppContext, user: AuthUser, dealId: string, terms: OfferTerms, message?: string | null) {
  assertCanTransact(user);
  return ctx.db.tx(async (sql) => {
    const deal = await lockDeal(sql, dealId);
    const actor = actorFor(user, deal);
    if (actor.role !== 'business' || deal.status !== 'draft') throw conflict('INVALID_TRANSITION', 'This draft cannot be sent');
    await validateTerms(sql, terms, deal.creator_id, user.id);
    const offer = await sql.one<{ id: string }>(`SELECT id FROM offers WHERE deal_id=$1`, [deal.id]);
    await sql.exec(`UPDATE deals SET draft_terms=NULL, delivery_mode=$2, revisions_included=$3 WHERE id=$1`, [deal.id, terms.deliveryMode, terms.revisionsIncluded]);
    await insertVersion(sql, deal, offer.id, 1, actor, terms, message ?? null);
    const sent = await transitionDeal(sql, deal, 'send_offer', actor, { description: 'Offer sent' });
    const parties = await dealParties(sql, deal);
    await notify(ctx, sql, parties.creator_user_id, 'offer_new', { counterpart: parties.business_name, deliverable: deliverableSummary(terms), reference: deal.reference }, deal.id);
    await track(sql, ctx.cfg.ANALYTICS_HASH_SECRET, 'offer_sent', user.id, { price: terms.price });
    return sent;
  });
}

/** Creates a deal from a creator application (creator's proposal is version 1). */
export async function createDealFromApplication(ctx: AppContext, sql: Sql, user: AuthUser, applicationId: string) {
  const app = await sql.maybe<{
    id: string; campaign_id: string; creator_id: string; proposed_price: number; package_id: string | null; status: string; pitch: string;
    business_id: string; deliverable_type: string; quantity: number; delivery_mode: 'posted' | 'ugc_only'; platforms: string[]; usage_rights: string; content_deadline_days: number; creator_user_id: string; is_demo: boolean; title: string;
  }>(
    `SELECT a.*, c.business_id, cd.deliverable_type, cd.quantity, cd.delivery_mode, c.platforms, c.usage_rights, c.content_deadline_days, cp.user_id AS creator_user_id, c.is_demo, c.title
       FROM campaign_applications a
       JOIN campaigns c ON c.id = a.campaign_id
       JOIN campaign_deliverables cd ON cd.campaign_id = c.id
       JOIN creator_profiles cp ON cp.id = a.creator_id
      WHERE a.id=$1 FOR UPDATE OF a`,
    [applicationId],
  );
  if (!app || app.business_id !== user.businessId) throw notFound('Application');
  if (app.status !== 'submitted' && app.status !== 'shortlisted') throw conflict('APPLICATION_CLOSED', 'This application has already been handled');
  const terms: OfferTerms = {
    packageId: app.package_id,
    platform: (app.platforms[0] ?? 'instagram') as OfferTerms['platform'],
    deliverableType: app.deliverable_type as OfferTerms['deliverableType'],
    quantity: app.quantity,
    maxDurationSeconds: null,
    deliveryMode: app.delivery_mode,
    deadlineDays: app.content_deadline_days,
    revisionsIncluded: 1,
    brandTags: [],
    hashtags: [],
    captionRequirements: null,
    disclosureText: null,
    promoCode: null,
    logoWithinSeconds: null,
    prohibitedContent: null,
    productDetails: null,
    locationDetails: null,
    usageRights: app.usage_rights,
    usageRightsDays: null,
    exclusivity: null,
    additionalInstructions: `From campaign "${app.title}". Creator pitch: ${app.pitch}`,
    brandAssetUploadIds: [],
    price: app.proposed_price,
  };
  const { deal, offerId } = await createDealShell(sql, {
    businessId: app.business_id,
    creatorId: app.creator_id,
    createdBy: user.id,
    terms,
    campaignId: app.campaign_id,
    applicationId: app.id,
    draft: false,
    isDemo: app.is_demo,
  });
  const creatorActor: Actor = { userId: app.creator_user_id, role: 'creator' };
  await insertVersion(sql, deal, offerId, 1, creatorActor, terms, 'Proposal from campaign application');
  const sent = await transitionDeal(sql, deal, 'send_offer', creatorActor, { description: 'Application accepted for negotiation' });
  await sql.exec(`UPDATE campaign_applications SET status='accepted', deal_id=$2 WHERE id=$1`, [app.id, deal.id]);
  return sent;
}

/** Marks an expired active version and the deal as expired, in its own transaction. */
export async function expireIfNeeded(ctx: AppContext, dealId: string): Promise<boolean> {
  return ctx.db.tx(async (sql) => {
    const deal = await sql.maybe<DealRow>(`SELECT * FROM deals WHERE id=$1 FOR UPDATE`, [dealId]);
    if (!deal || (deal.status !== 'offer_sent' && deal.status !== 'counter_offered')) return false;
    const active = await sql.maybe<OfferVersionRow>(`SELECT * FROM offer_versions WHERE deal_id=$1 AND status='active'`, [dealId]);
    if (!active || !isExpired({ expiresAt: active.expires_at })) return false;
    await sql.exec(`UPDATE offer_versions SET status='expired' WHERE id=$1`, [active.id]);
    await transitionDeal(sql, deal, 'expire_offer', { userId: null, role: 'system' }, {
      description: 'The offer expired before it was accepted. Send a new offer to continue.',
    });
    return true;
  });
}

async function respondPrelude(ctx: AppContext, sql: Sql, user: AuthUser, dealId: string, offerVersionId: string) {
  const deal = await lockDeal(sql, dealId);
  const actor = actorFor(user, deal);
  if (actor.role !== 'business' && actor.role !== 'creator') throw forbidden('Only the deal parties can respond to offers');
  const active = await sql.maybe<OfferVersionRow>(`SELECT * FROM offer_versions WHERE deal_id=$1 AND status='active' FOR UPDATE`, [dealId]);
  try {
    assertCanRespond(
      active ? { id: active.id, status: active.status, senderRole: active.sender_role, expiresAt: active.expires_at } : null,
      offerVersionId,
      actor.role,
    );
  } catch (e) {
    if (e instanceof OfferRuleError) {
      throw conflict(e.code === 'OWN_OFFER' ? 'OWN_OFFER' : e.code === 'EXPIRED' ? 'OFFER_EXPIRED' : 'STALE_OFFER', e.message);
    }
    throw e;
  }
  return { deal, actor, active: active! };
}

export async function counterOffer(ctx: AppContext, user: AuthUser, dealId: string, input: { offerVersionId: string; terms: OfferTerms; message?: string | null }) {
  assertCanTransact(user);
  await expireIfNeeded(ctx, dealId);
  return ctx.db.tx(async (sql) => {
    const { deal, actor, active } = await respondPrelude(ctx, sql, user, dealId, input.offerVersionId);
    await validateTerms(sql, input.terms, deal.creator_id, user.id);
    await sql.exec(`UPDATE offer_versions SET status='superseded', responded_at=now(), responded_by=$2 WHERE id=$1`, [active.id, user.id]);
    const v = await insertVersion(sql, deal, active.offer_id, active.version + 1, actor, input.terms, input.message ?? null);
    const updated = await transitionDeal(sql, deal, 'counter_offer', actor, {
      description: `Counter-offer (v${v.version}) sent by the ${actor.role}`,
      extraSet: { delivery_mode: input.terms.deliveryMode, revisions_included: input.terms.revisionsIncluded },
    });
    const parties = await dealParties(sql, deal);
    const to = actor.role === 'business' ? parties.creator_user_id : parties.business_user_id;
    const from = actor.role === 'business' ? parties.business_name : parties.creator_name;
    await notify(ctx, sql, to, 'offer_countered', { counterpart: from, reference: deal.reference }, deal.id);
    await track(sql, ctx.cfg.ANALYTICS_HASH_SECRET, 'counter_offer_sent', user.id, { role: actor.role });
    return updated;
  });
}

export async function acceptOffer(ctx: AppContext, user: AuthUser, dealId: string, offerVersionId: string) {
  assertCanTransact(user);
  await expireIfNeeded(ctx, dealId);
  return ctx.db.tx(async (sql) => {
    const { deal, actor, active } = await respondPrelude(ctx, sql, user, dealId, offerVersionId);
    // Re-validate price against current limits at acceptance time.
    await validateTerms(sql, active.terms, deal.creator_id, active.sender_user_id);
    await sql.exec(`UPDATE offer_versions SET status='accepted', responded_at=now(), responded_by=$2 WHERE id=$1`, [active.id, user.id]);
    const updated = await transitionDeal(sql, deal, 'accept_offer', actor, {
      description: `Both parties agreed to v${active.version} of the terms`,
      extraSet: {
        agreed_offer_version_id: active.id,
        agreed_terms: active.terms,
        agreed_price: active.price,
        agreed_at: new Date(),
        delivery_mode: active.terms.deliveryMode,
        revisions_included: active.terms.revisionsIncluded,
      },
    });
    const t = active.terms;
    await sql.exec(
      `INSERT INTO deal_deliverables (deal_id, platform, deliverable_type, quantity, max_duration_seconds, delivery_mode) VALUES ($1,$2,$3,$4,$5,$6)`,
      [deal.id, t.platform, t.deliverableType, t.quantity, t.maxDurationSeconds ?? null, t.deliveryMode],
    );
    for (const [i, item] of buildReviewChecklist(t).entries()) {
      await sql.exec(`INSERT INTO deal_requirements (deal_id, key, label, position) VALUES ($1,$2,$3,$4)`, [deal.id, item.key, item.label, i]);
    }
    const parties = await dealParties(sql, deal);
    const to = actor.role === 'business' ? parties.creator_user_id : parties.business_user_id;
    const from = actor.role === 'business' ? parties.business_name : parties.creator_name;
    await notify(ctx, sql, to, 'offer_accepted', { counterpart: from, reference: deal.reference }, deal.id);
    await audit(sql, { id: user.id, role: actor.role }, 'deal.terms_agreed', 'deal', deal.id, { offerVersionId: active.id, price: active.price });
    await track(sql, ctx.cfg.ANALYTICS_HASH_SECRET, 'offer_accepted', user.id, { role: actor.role, version: active.version });
    return updated;
  });
}

export async function declineOffer(ctx: AppContext, user: AuthUser, dealId: string, offerVersionId: string, reason?: string | null) {
  await expireIfNeeded(ctx, dealId);
  return ctx.db.tx(async (sql) => {
    const { deal, actor, active } = await respondPrelude(ctx, sql, user, dealId, offerVersionId);
    await sql.exec(`UPDATE offer_versions SET status='declined', responded_at=now(), responded_by=$2 WHERE id=$1`, [active.id, user.id]);
    const updated = await transitionDeal(sql, deal, 'decline_offer', actor, {
      description: `The ${actor.role} declined the offer${reason ? `: ${reason}` : ''}`,
      extraSet: { cancelled_reason: reason ?? 'Offer declined' },
    });
    const parties = await dealParties(sql, deal);
    const to = actor.role === 'business' ? parties.creator_user_id : parties.business_user_id;
    const from = actor.role === 'business' ? parties.business_name : parties.creator_name;
    await notify(ctx, sql, to, 'offer_declined', { counterpart: from, reference: deal.reference }, deal.id);
    return updated;
  });
}

/** Withdraw own active offer: the sender cancels before the counterparty responds. */
export async function cancelDeal(ctx: AppContext, user: AuthUser, dealId: string, reason: string) {
  return ctx.db.tx(async (sql) => {
    const deal = await lockDeal(sql, dealId);
    const actor = actorFor(user, deal);
    const inFlight = await sql.maybe(
      `SELECT 1 FROM payments WHERE deal_id=$1 AND status IN ('checkout_created','processing','requires_action','succeeded')`,
      [deal.id],
    );
    if (inFlight) throw conflict('PAYMENT_IN_PROGRESS', 'A payment exists for this deal. Contact support to cancel it.');
    await sql.exec(`UPDATE offer_versions SET status='withdrawn', responded_at=now(), responded_by=$2 WHERE deal_id=$1 AND status='active'`, [deal.id, user.id]);
    const updated = await transitionDeal(sql, deal, 'cancel', actor, {
      description: `Deal cancelled by the ${actor.role}: ${reason}`,
      extraSet: { cancelled_reason: reason },
    });
    if (actor.role !== 'admin') {
      const parties = await dealParties(sql, deal);
      const to = actor.role === 'business' ? parties.creator_user_id : parties.business_user_id;
      const from = actor.role === 'business' ? parties.business_name : parties.creator_name;
      await notify(ctx, sql, to, 'offer_declined', { counterpart: from, reference: deal.reference }, deal.id);
    }
    await audit(sql, { id: user.id, role: actor.role }, 'deal.cancelled', 'deal', deal.id, { reason });
    return updated;
  });
}

export { counterparty };
