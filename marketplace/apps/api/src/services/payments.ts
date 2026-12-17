import { randomUUID } from 'node:crypto';
import {
  FEE_MODE_EXPLANATIONS,
  calculateQuote,
  formatAED,
  isPayoutFrozen,
  type CheckoutQuoteDTO,
  type CheckoutSessionDTO,
  type FeeQuote,
  type PaymentDTO,
  type PaymentStatus,
} from '@cm/shared';
import type { AppContext, AuthUser } from '../context';
import type { Sql } from '../db';
import { audit } from '../lib/audit';
import { track } from '../lib/analytics';
import { AppError, conflict, forbidden, notFound } from '../lib/errors';
import { iso } from '../lib/format';
import {
  PAYMENT_EVENT_STATUS,
  ProviderUnavailableError,
  WebhookVerificationError,
  type ProviderEvent,
} from '../providers/payments/types';
import { dealParties, loadDealForUser, lockDeal, logActivity, transitionDeal, type DealRow } from './deals';
import { notify } from './notifications';
import { assertCanTransact } from './offers';
import { dealPromotion } from './promotions';
import { assertBusinessCanPay, assertCreatorCanBePaid } from './legal';
import { recordAcceptance } from './terms';
import { getFeeSettings, getSetting } from './settings';

export interface PaymentRow {
  id: string;
  deal_id: string;
  fee_calculation_id: string;
  provider: string;
  provider_reference: string | null;
  provider_status: string | null;
  status: PaymentStatus;
  amount: number;
  currency: string;
  idempotency_key: string;
  checkout_url: string | null;
  payer_user_id: string;
  created_at: Date;
  updated_at: Date;
}

const OPEN_PAYMENT_STATUSES: PaymentStatus[] = ['not_started', 'checkout_created', 'processing', 'requires_action'];
const SUCCESS_STATUSES: PaymentStatus[] = ['succeeded', 'partially_refunded', 'refunded'];
const PAYABLE_DEAL_STATUSES = ['accepted_pending_payment', 'payment_pending'];

export function paymentMode(ctx: AppContext): 'sandbox' | 'live' | 'unavailable' {
  if (ctx.payments.name === 'none') return 'unavailable';
  return ctx.payments.mode;
}

export function toPaymentDTO(p: PaymentRow, refunded = 0): PaymentDTO {
  return {
    id: p.id,
    status: p.status,
    providerStatus: p.provider_status,
    provider: p.provider,
    amount: p.amount,
    currency: p.currency,
    createdAt: iso(p.created_at)!,
    updatedAt: iso(p.updated_at)!,
    refundedAmount: refunded,
  };
}

async function serverQuote(sql: Sql, deal: DealRow): Promise<{ quote: FeeQuote; settings: unknown }> {
  if (!deal.agreed_price) throw conflict('DEAL_NOT_AGREED', 'Both parties must agree on the terms before payment');
  const settings = await getFeeSettings(sql);
  const promo = await dealPromotion(sql, deal.business_id, deal.creator_id, deal.id);
  return { quote: calculateQuote(deal.agreed_price, settings, promo), settings: { ...settings, promotion: promo } };
}

export async function checkoutQuote(ctx: AppContext, user: AuthUser, dealId: string): Promise<CheckoutQuoteDTO> {
  const sql = ctx.db.sql;
  const { deal, actor } = await loadDealForUser(sql, dealId, user);
  if (actor.role !== 'business') throw forbidden('Only the business on this deal can pay');
  const { quote } = await serverQuote(sql, deal);
  const existing = await sql.maybe<PaymentRow>(`SELECT * FROM payments WHERE deal_id=$1 ORDER BY created_at DESC LIMIT 1`, [deal.id]);
  const legal = await getSetting(sql, 'legal');
  const mode = paymentMode(ctx);
  let payable = PAYABLE_DEAL_STATUSES.includes(deal.status);
  let reason: string | null = null;
  if (existing && SUCCESS_STATUSES.includes(existing.status)) {
    payable = false;
    reason = 'This deal has already been paid.';
  } else if (!payable) {
    reason = 'This deal is no longer awaiting payment.';
  } else if (mode === 'unavailable') {
    payable = false;
    reason = 'Payment is temporarily unavailable. Your deal has not been marked as paid.';
  }
  return {
    dealId: deal.id,
    payable,
    reason,
    quote,
    explanation: FEE_MODE_EXPLANATIONS[quote.feeMode].business,
    paymentMode: mode,
    supportedMethods: ctx.payments.supportedMethods,
    existingPayment: existing ? toPaymentDTO(existing) : null,
    legal: { termsUrl: legal.termsUrl, refundPolicyUrl: legal.refundPolicyUrl, privacyUrl: legal.privacyUrl },
    releaseExplanation:
      'Your payment is processed by our payment partner. The creator starts work once the partner confirms payment. ' +
      'The creator is paid only after you approve the content' +
      (deal.delivery_mode === 'posted' ? ', the live post is confirmed,' : '') +
      ' and our team checks the release conditions. If something goes wrong, you can open a dispute from the deal.',
  };
}

/**
 * Creates (or idempotently returns) a provider checkout session.
 * Every amount is recomputed here; the client's `expectedTotal` is only compared, never used.
 */
export async function createCheckoutSession(
  ctx: AppContext,
  user: AuthUser,
  dealId: string,
  input: { expectedTotal: number; idempotencyKey: string },
): Promise<CheckoutSessionDTO> {
  assertCanTransact(user);
  if (paymentMode(ctx) === 'unavailable') {
    throw new AppError(503, 'PROVIDER_UNAVAILABLE', 'Payment is temporarily unavailable. Your deal has not been marked as paid.');
  }
  const idemKey = `${user.id}:${dealId}:${input.idempotencyKey}`;

  const prepared = await ctx.db.tx(async (sql) => {
    const replay = await sql.maybe<PaymentRow>(`SELECT * FROM payments WHERE idempotency_key=$1`, [idemKey]);
    if (replay) return { payment: replay, fresh: false };

    const deal = await lockDeal(sql, dealId);
    const { actor } = await loadDealForUser(sql, dealId, user);
    if (actor.role !== 'business') throw forbidden('Only the business on this deal can pay');
    const biz = await sql.one<{ status: string }>(`SELECT status FROM business_profiles WHERE id=$1`, [deal.business_id]);
    if (biz.status === 'suspended' || biz.status === 'restricted') throw forbidden('Your business account is restricted');
    await assertBusinessCanPay(sql, deal.business_id);
    // The business accepted the Payment Terms with this payment (agreeToTerms is required by the schema).
    if (!replay) await recordAcceptance(sql, user.id, ['payment_terms'], 'payment', { dealId: deal.id });

    const paid = await sql.maybe(`SELECT 1 FROM payments WHERE deal_id=$1 AND status = ANY($2)`, [deal.id, SUCCESS_STATUSES]);
    if (paid) throw conflict('ALREADY_PAID', 'This deal has already been paid.');
    if (!PAYABLE_DEAL_STATUSES.includes(deal.status)) {
      throw conflict('DEAL_NOT_PAYABLE', 'This deal is no longer awaiting payment. Return to the deal to see its latest status.');
    }
    const { quote, settings } = await serverQuote(sql, deal);
    if (quote.businessTotal !== input.expectedTotal) {
      throw conflict('QUOTE_CHANGED', `The total has changed to ${formatAED(quote.businessTotal)}. Please review the updated amount before paying.`, { quote });
    }
    // Re-use an open session for the same amount instead of creating a duplicate charge.
    const open = await sql.maybe<PaymentRow>(
      `SELECT * FROM payments WHERE deal_id=$1 AND status = ANY($2) AND amount=$3 AND checkout_url IS NOT NULL ORDER BY created_at DESC LIMIT 1`,
      [deal.id, OPEN_PAYMENT_STATUSES, quote.businessTotal],
    );
    if (open) return { payment: open, fresh: false };

    const fc = await sql.one<{ id: string }>(
      `INSERT INTO fee_calculations (deal_id, fee_mode, commission_bps, deal_price, business_fee, creator_fee, business_discount, creator_discount, tax_amount, business_total, creator_payout, platform_revenue, quote, settings_snapshot)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING id`,
      [deal.id, quote.feeMode, quote.commissionBps, quote.dealPrice, quote.businessFee, quote.creatorFee, quote.businessFeeDiscount, quote.creatorFeeDiscount, quote.tax?.amount ?? 0, quote.businessTotal, quote.creatorPayout, quote.platformRevenue, quote, settings],
    );
    const payment = await sql.one<PaymentRow>(
      `INSERT INTO payments (deal_id, fee_calculation_id, provider, status, amount, idempotency_key, payer_user_id)
       VALUES ($1,$2,$3,'not_started',$4,$5,$6) RETURNING *`,
      [deal.id, fc.id, ctx.payments.name, quote.businessTotal, idemKey, user.id],
    );
    if (deal.status === 'accepted_pending_payment') {
      await transitionDeal(sql, deal, 'start_checkout', actor, { description: 'Checkout started' });
    }
    await track(sql, ctx.cfg.ANALYTICS_HASH_SECRET, 'checkout_started', user.id, { amount: quote.businessTotal });
    return { payment, fresh: true };
  });

  let payment = prepared.payment;
  if (!payment.checkout_url) {
    try {
      const ref = await ctx.db.sql.maybe<{ reference: string }>(`SELECT reference FROM deals WHERE id=$1`, [dealId]);
      const session = await ctx.payments.createCheckoutSession({
        paymentId: payment.id,
        amount: payment.amount,
        currency: payment.currency,
        description: `Deal ${ref?.reference ?? dealId}`,
        idempotencyKey: payment.id,
        returnUrl: `${ctx.cfg.APP_RETURN_URL}?dealId=${dealId}&paymentId=${payment.id}`,
      });
      payment = await ctx.db.tx(async (sql) => {
        const p = await sql.one<PaymentRow>(
          `UPDATE payments SET provider_reference=$2, provider_status=$3, status='checkout_created', checkout_url=$4 WHERE id=$1 RETURNING *`,
          [payment.id, session.providerReference, session.providerStatus, session.checkoutUrl],
        );
        await sql.exec(`INSERT INTO payment_attempts (payment_id, status, provider_status, source) VALUES ($1,'checkout_created',$2,'checkout_created')`, [p.id, session.providerStatus]);
        return p;
      });
    } catch (err) {
      await ctx.db.tx(async (sql) => {
        await sql.exec(`UPDATE payments SET status='failed', provider_status='provider_unavailable' WHERE id=$1`, [payment.id]);
        await sql.exec(`INSERT INTO payment_attempts (payment_id, status, provider_status, source, detail) VALUES ($1,'failed','provider_unavailable','checkout_created',$2)`, [payment.id, { error: String(err) }]);
        const deal = await lockDeal(sql, dealId);
        if (deal.status === 'payment_pending') {
          await transitionDeal(sql, deal, 'checkout_abandoned', { userId: null, role: 'system' }, { description: 'Payment provider unavailable; deal returned to awaiting payment' });
        }
      });
      if (err instanceof ProviderUnavailableError || err instanceof Error) {
        throw new AppError(503, 'PROVIDER_UNAVAILABLE', 'Payment is temporarily unavailable. Your deal has not been marked as paid.');
      }
      throw err;
    }
  }
  return {
    paymentId: payment.id,
    checkoutUrl: payment.checkout_url!,
    returnUrlScheme: ctx.cfg.APP_RETURN_URL,
    status: payment.status,
    mode: ctx.payments.mode,
  };
}

/** Ledger postings when the provider confirms a payment. */
async function postPaymentLedger(sql: Sql, payment: PaymentRow, quote: FeeQuote, source: string) {
  const rows: [string, string, number, string][] = [
    ['business_payment', 'debit', payment.amount, 'payment_captured'],
    ['platform_revenue', 'credit', quote.platformRevenue, 'platform_fee'],
    ['creator_payable', 'credit', quote.creatorPayout, 'creator_payable'],
  ];
  if (quote.tax) rows.push(['tax_payable', 'credit', quote.tax.amount, 'tax']);
  for (const [account, direction, amount, type] of rows) {
    await sql.exec(
      `INSERT INTO ledger_entries (deal_id, account, direction, amount, entry_type, reference_type, reference_id, source)
       VALUES ($1,$2,$3,$4,$5,'payment',$6,$7)`,
      [payment.deal_id, account, direction, amount, type, payment.id, source],
    );
  }
}

/**
 * Applies an AUTHORITATIVE payment status (from a verified webhook or the provider's status API).
 * Idempotent: re-applying the same status is a no-op.
 */
export async function applyPaymentStatus(
  ctx: AppContext,
  sql: Sql,
  paymentId: string,
  status: PaymentStatus,
  providerStatus: string,
  source: 'webhook' | 'reconciliation',
  detail: Record<string, unknown> = {},
) {
  const payment = await sql.one<PaymentRow>(`SELECT * FROM payments WHERE id=$1 FOR UPDATE`, [paymentId]);
  await sql.exec(`INSERT INTO payment_attempts (payment_id, status, provider_status, source, detail) VALUES ($1,$2,$3,$4,$5)`, [payment.id, status, providerStatus, source, detail]);
  if (payment.status === status) return payment;
  if (SUCCESS_STATUSES.includes(payment.status) && !SUCCESS_STATUSES.includes(status)) {
    // Never downgrade a confirmed payment because of an out-of-order event.
    return payment;
  }
  const updated = await sql.one<PaymentRow>(
    `UPDATE payments SET status=$2, provider_status=$3, succeeded_at = CASE WHEN $2='succeeded' THEN now() ELSE succeeded_at END WHERE id=$1 RETURNING *`,
    [payment.id, status, providerStatus],
  );
  const deal = await lockDeal(sql, payment.deal_id);
  const system = { userId: null, role: 'system' as const };

  if (status === 'succeeded') {
    const fc = await sql.one<{ quote: FeeQuote }>(`SELECT quote FROM fee_calculations WHERE id=$1`, [payment.fee_calculation_id]);
    await postPaymentLedger(sql, updated, fc.quote, source);
    const settings = await sql.one<{ settings_snapshot: { promotion?: { businessPromotionId?: string; creatorPromotionId?: string } } }>(
      `SELECT settings_snapshot FROM fee_calculations WHERE id=$1`,
      [payment.fee_calculation_id],
    );
    const promo = settings.settings_snapshot.promotion;
    if (fc.quote.promotion.business && promo?.businessPromotionId) {
      await sql.exec(`INSERT INTO promotion_redemptions (promotion_id, participant_id, deal_id, amount_waived) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING`, [promo.businessPromotionId, deal.business_id, deal.id, fc.quote.businessFeeDiscount]);
    }
    if (fc.quote.promotion.creator && promo?.creatorPromotionId) {
      await sql.exec(`INSERT INTO promotion_redemptions (promotion_id, participant_id, deal_id, amount_waived) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING`, [promo.creatorPromotionId, deal.creator_id, deal.id, fc.quote.creatorFeeDiscount]);
    }
    if (deal.status === 'payment_pending' || deal.status === 'accepted_pending_payment') {
      const deadlineDays = deal.agreed_terms?.deadlineDays ?? 14;
      await transitionDeal(sql, deal, 'confirm_payment', system, {
        description: 'Payment confirmed by the payment partner. The creator can start work.',
        extraSet: { funded_at: new Date(), deadline_at: new Date(Date.now() + deadlineDays * 86400_000) },
        metadata: { paymentId: payment.id, source },
      });
      const parties = await dealParties(sql, deal);
      await notify(ctx, sql, parties.creator_user_id, 'payment_confirmed', { reference: deal.reference }, deal.id);
      await notify(ctx, sql, parties.business_user_id, 'payment_confirmed', { reference: deal.reference }, deal.id);
      await track(sql, ctx.cfg.ANALYTICS_HASH_SECRET, 'payment_confirmed', parties.business_user_id, { amount: payment.amount });
    } else {
      // Payment confirmed for a deal that is no longer payable (e.g. cancelled meanwhile): surface to admins.
      await logActivity(sql, deal.id, system, 'payment_needs_attention', 'A payment was confirmed for a deal that was no longer awaiting payment. Our team will review it.', deal.status, deal.status, { paymentId: payment.id });
      await audit(sql, { id: null, role: 'system' }, 'payment.orphaned_success', 'payment', payment.id, { dealStatus: deal.status });
    }
  } else if ((status === 'failed' || status === 'cancelled') && deal.status === 'payment_pending') {
    const otherOpen = await sql.maybe(`SELECT 1 FROM payments WHERE deal_id=$1 AND id<>$2 AND status = ANY($3)`, [deal.id, payment.id, OPEN_PAYMENT_STATUSES]);
    if (!otherOpen) {
      await transitionDeal(sql, deal, 'checkout_abandoned', system, {
        description: status === 'failed' ? 'Payment could not be completed. No payment was confirmed.' : 'Payment was cancelled. No payment was confirmed.',
        metadata: { paymentId: payment.id },
      });
    }
  }
  return updated;
}

/** Webhook entry point: verify -> dedupe by event id -> process in a transaction. */
export async function handleProviderWebhook(ctx: AppContext, rawBody: Buffer, headers: Record<string, string | string[] | undefined>) {
  let event: ProviderEvent;
  try {
    event = ctx.payments.verifyWebhook(rawBody, headers);
  } catch (err) {
    if (err instanceof WebhookVerificationError) {
      ctx.log.warn(`Rejected webhook: ${err.message}`);
      throw new AppError(400, 'INVALID_SIGNATURE', 'Webhook signature verification failed');
    }
    throw err;
  }
  const inserted = await ctx.db.sql.maybe<{ id: string }>(
    `INSERT INTO provider_events (provider, event_id, type, payload, signature_valid) VALUES ($1,$2,$3,$4,true)
     ON CONFLICT (provider, event_id) DO NOTHING RETURNING id`,
    [ctx.payments.name, event.eventId, event.type, event.raw],
  );
  let eventRowId = inserted?.id;
  if (!eventRowId) {
    const existing = await ctx.db.sql.one<{ id: string; status: string }>(`SELECT id, status FROM provider_events WHERE provider=$1 AND event_id=$2`, [ctx.payments.name, event.eventId]);
    if (existing.status === 'processed' || existing.status === 'ignored') return { duplicate: true, status: existing.status };
    eventRowId = existing.id; // previously failed or interrupted: safe retry
  }
  try {
    const outcome = await ctx.db.tx(async (sql) => {
      const locked = await sql.one<{ status: string }>(`SELECT status FROM provider_events WHERE id=$1 FOR UPDATE`, [eventRowId]);
      if (locked.status === 'processed' || locked.status === 'ignored') return locked.status;
      const result = await processEvent(ctx, sql, event);
      await sql.exec(`UPDATE provider_events SET status=$2, processed_at=now(), attempts=attempts+1, error=NULL WHERE id=$1`, [eventRowId, result]);
      return result;
    });
    return { duplicate: false, status: outcome };
  } catch (err) {
    await ctx.db.sql.exec(`UPDATE provider_events SET status='failed', attempts=attempts+1, error=$2 WHERE id=$1`, [eventRowId, String(err)]);
    ctx.log.error({ msg: 'Webhook processing failed', eventId: event.eventId, err: String(err) });
    throw new AppError(500, 'WEBHOOK_PROCESSING_FAILED', 'Event could not be processed; it will be retried');
  }
}

async function processEvent(ctx: AppContext, sql: Sql, event: ProviderEvent): Promise<'processed' | 'ignored'> {
  const paymentStatus = PAYMENT_EVENT_STATUS[event.type];
  if (paymentStatus) {
    const payment = await sql.maybe<{ id: string; amount: number }>(`SELECT id, amount FROM payments WHERE provider=$1 AND provider_reference=$2`, [ctx.payments.name, event.objectReference]);
    if (!payment) return 'ignored';
    if (paymentStatus === 'succeeded' && event.amount != null && event.amount !== payment.amount) {
      throw new Error(`Amount mismatch for payment ${payment.id}: provider ${event.amount} vs expected ${payment.amount}`);
    }
    await applyPaymentStatus(ctx, sql, payment.id, paymentStatus, event.providerStatus, 'webhook', { eventId: event.eventId });
    return 'processed';
  }
  if (event.type === 'payout.paid' || event.type === 'payout.failed') {
    const payout = await sql.maybe<{ id: string; deal_id: string; status: string; amount: number }>(
      `SELECT * FROM payouts WHERE provider=$1 AND provider_reference=$2 FOR UPDATE`,
      [ctx.payments.name, event.objectReference],
    );
    if (!payout) return 'ignored';
    if (payout.status === 'paid' || payout.status === 'failed') return 'processed';
    const deal = await lockDeal(sql, payout.deal_id);
    const system = { userId: null, role: 'system' as const };
    const parties = await dealParties(sql, deal);
    if (event.type === 'payout.paid') {
      await sql.exec(`UPDATE payouts SET status='paid' WHERE id=$1`, [payout.id]);
      await sql.exec(
        `INSERT INTO ledger_entries (deal_id, account, direction, amount, entry_type, reference_type, reference_id, source) VALUES
         ($1,'creator_payable','debit',$2,'payout','payout',$3,'webhook'), ($1,'creator_paid','credit',$2,'payout','payout',$3,'webhook')`,
        [deal.id, payout.amount, payout.id],
      );
      if (deal.status === 'payout_processing') {
        await transitionDeal(sql, deal, 'complete', system, { description: 'Payout confirmed by the payment partner. Deal completed.', extraSet: { completed_at: new Date() } });
      }
      await notify(ctx, sql, parties.creator_user_id, 'payout_completed', { reference: deal.reference }, deal.id);
      await track(sql, ctx.cfg.ANALYTICS_HASH_SECRET, 'payout_completed', parties.creator_user_id, { amount: payout.amount });
      await track(sql, ctx.cfg.ANALYTICS_HASH_SECRET, 'deal_completed', parties.business_user_id, {});
    } else {
      await sql.exec(`UPDATE payouts SET status='failed', failure_reason=$2 WHERE id=$1`, [payout.id, event.failureReason ?? 'Provider reported a failure']);
      if (deal.status === 'payout_processing') {
        await transitionDeal(sql, deal, 'payout_failed', system, { description: 'The payout failed at the payment partner. Our team will retry it.' });
      }
      await audit(sql, { id: null, role: 'system' }, 'payout.failed', 'payout', payout.id, { reason: event.failureReason });
    }
    return 'processed';
  }
  if (event.type === 'account.updated') {
    const status = event.providerStatus === 'enabled' ? 'enabled' : event.providerStatus === 'restricted' ? 'restricted' : 'pending';
    const n = await sql.exec(`UPDATE connected_accounts SET status=$3 WHERE provider=$1 AND provider_account_id=$2`, [ctx.payments.name, event.objectReference, status]);
    return n ? 'processed' : 'ignored';
  }
  return 'ignored';
}

/**
 * Called when the user returns from hosted checkout. This NEVER confirms a payment by itself;
 * it records the return and asks the provider for the authoritative status.
 */
export async function reconcilePayment(ctx: AppContext, user: AuthUser | null, paymentId: string, source: 'client_return' | 'reconciliation') {
  const payment = await ctx.db.sql.maybe<PaymentRow>(`SELECT * FROM payments WHERE id=$1`, [paymentId]);
  if (!payment) throw notFound('Payment');
  if (user) await loadDealForUser(ctx.db.sql, payment.deal_id, user); // authorisation
  if (source === 'client_return') {
    await ctx.db.sql.exec(`INSERT INTO payment_attempts (payment_id, status, provider_status, source) VALUES ($1,$2,$3,'client_return')`, [payment.id, payment.status, payment.provider_status]);
  }
  if (payment.provider_reference && OPEN_PAYMENT_STATUSES.includes(payment.status)) {
    try {
      const authoritative = await ctx.payments.getPaymentStatus(payment.provider_reference);
      if (authoritative.status !== payment.status && authoritative.status !== 'checkout_created') {
        await ctx.db.tx((sql) => applyPaymentStatus(ctx, sql, payment.id, authoritative.status, authoritative.providerStatus, 'reconciliation'));
      }
    } catch (err) {
      ctx.log.warn(`Reconciliation failed for ${payment.id}: ${String(err)}`);
    }
  }
  const fresh = await ctx.db.sql.one<PaymentRow>(`SELECT * FROM payments WHERE id=$1`, [paymentId]);
  const refunded = await ctx.db.sql.one<{ total: number }>(`SELECT COALESCE(SUM(amount),0)::bigint AS total FROM refunds WHERE payment_id=$1 AND status='succeeded'`, [paymentId]);
  return toPaymentDTO(fresh, refunded.total);
}

// ---------------- Refunds (admin) ----------------
export async function refundPayment(ctx: AppContext, admin: AuthUser, paymentId: string, amount: number, reason: string, ip?: string) {
  const payment = await ctx.db.sql.maybe<PaymentRow>(`SELECT * FROM payments WHERE id=$1`, [paymentId]);
  if (!payment) throw notFound('Payment');
  if (!['succeeded', 'partially_refunded'].includes(payment.status)) throw conflict('NOT_REFUNDABLE', 'Only confirmed payments can be refunded');
  const refundedSoFar = await ctx.db.sql.one<{ total: number }>(`SELECT COALESCE(SUM(amount),0)::bigint AS total FROM refunds WHERE payment_id=$1 AND status IN ('succeeded','pending')`, [paymentId]);
  if (refundedSoFar.total + amount > payment.amount) throw conflict('REFUND_EXCEEDS_PAYMENT', 'The refund would exceed the amount paid');
  const deal = await ctx.db.sql.one<DealRow>(`SELECT * FROM deals WHERE id=$1`, [payment.deal_id]);
  const full = refundedSoFar.total + amount === payment.amount;
  if (full && !['disputed', 'on_hold', 'payment_funded', 'in_progress', 'cancelled'].includes(deal.status)) {
    throw conflict('DEAL_NOT_REFUNDABLE', 'Put the deal on hold or resolve it through a dispute before a full refund');
  }
  const idem = randomUUID();
  const refund = await ctx.db.sql.one<{ id: string }>(
    `INSERT INTO refunds (payment_id, deal_id, amount, reason, status, idempotency_key, actor_user_id) VALUES ($1,$2,$3,$4,'pending',$5,$6) RETURNING id`,
    [payment.id, payment.deal_id, amount, reason, idem, admin.id],
  );
  await audit(ctx.db.sql, { id: admin.id, role: admin.role, ip }, 'refund.requested', 'payment', payment.id, { amount, reason, refundId: refund.id });
  let result: { providerReference: string; status: 'pending' | 'succeeded' | 'failed' };
  try {
    result = await ctx.payments.createRefund({ providerPaymentReference: payment.provider_reference!, amount, currency: payment.currency, idempotencyKey: idem, reason });
  } catch {
    await ctx.db.sql.exec(`UPDATE refunds SET status='failed' WHERE id=$1`, [refund.id]);
    throw new AppError(503, 'PROVIDER_UNAVAILABLE', 'The payment partner is unavailable. The refund was not created.');
  }
  if (result.status === 'failed') {
    // Record the decline (committed) before reporting it.
    await ctx.db.sql.exec(`UPDATE refunds SET status='failed', provider_reference=$2 WHERE id=$1`, [refund.id, result.providerReference]);
    await audit(ctx.db.sql, { id: admin.id, role: admin.role, ip }, 'refund.failed', 'refund', refund.id, { providerReference: result.providerReference });
    throw conflict('REFUND_FAILED', 'The payment partner declined the refund');
  }
  return ctx.db.tx(async (sql) => {
    await sql.exec(`UPDATE refunds SET status=$2, provider_reference=$3 WHERE id=$1`, [refund.id, result.status, result.providerReference]);
    if (result.status === 'succeeded') {
      await sql.exec(
        `INSERT INTO ledger_entries (deal_id, account, direction, amount, entry_type, reference_type, reference_id, actor_user_id, source, memo)
         VALUES ($1,'refund','debit',$2,'refund','refund',$3,$4,'admin',$5)`,
        [payment.deal_id, amount, refund.id, admin.id, reason],
      );
      await sql.exec(`UPDATE payments SET status=$2 WHERE id=$1`, [payment.id, full ? 'refunded' : 'partially_refunded']);
      const lockedDeal = await lockDeal(sql, payment.deal_id);
      if (full && lockedDeal.status !== 'cancelled' && lockedDeal.status !== 'refunded') {
        await transitionDeal(sql, lockedDeal, 'refund', { userId: admin.id, role: 'admin' }, { description: 'The payment was refunded in full through our payment partner.' });
      } else {
        await logActivity(sql, lockedDeal.id, { userId: admin.id, role: 'admin' }, 'refund', `A ${full ? 'full' : 'partial'} refund of ${formatAED(amount)} was issued through our payment partner.`);
      }
    }
    await audit(sql, { id: admin.id, role: admin.role, ip }, 'refund.completed', 'refund', refund.id, { status: result.status, providerReference: result.providerReference });
    return { refundId: refund.id, status: result.status };
  });
}

// ---------------- Payouts ----------------
export async function initiatePayout(ctx: AppContext, admin: AuthUser, dealId: string, reason: string, ip?: string) {
  return createPayout(ctx, admin, 'admin', dealId, reason, ip);
}

/**
 * The creator cashes out their own deal once the hold has ended. Only from payout_pending,
 * which the system enters after approval (UGC) or a confirmed live post, and never during a
 * dispute. The amount is always the server-side creator payout from the fee snapshot.
 */
export async function creatorCashOut(ctx: AppContext, creator: AuthUser, dealId: string, ip?: string) {
  const deal = await ctx.db.sql.maybe<{ creator_id: string; status: string; payout_available_at: Date | null }>(
    `SELECT creator_id, status, payout_available_at FROM deals WHERE id=$1`,
    [dealId],
  );
  if (!deal || !creator.creatorId || deal.creator_id !== creator.creatorId) throw forbidden('Only the creator on this deal can cash out');
  const release = await getSetting(ctx.db.sql, 'payout_release');
  if (!release.creatorCashOut) throw conflict('CASH_OUT_OFF', 'Cash out is handled by our team for now. You will be notified when the payout is sent.');
  if (deal.status !== 'payout_pending') throw conflict('NOT_READY_FOR_CASH_OUT', 'This deal is not ready for cash out yet');
  if (!deal.payout_available_at || deal.payout_available_at.getTime() > Date.now()) {
    throw conflict('CASH_OUT_ON_HOLD', 'Not ready for cash out yet', deal.payout_available_at ? { availableAt: deal.payout_available_at.toISOString() } : undefined);
  }
  return createPayout(ctx, creator, 'creator', dealId, 'Creator cash out', ip);
}

async function createPayout(ctx: AppContext, initiator: AuthUser, kind: 'admin' | 'creator', dealId: string, reason: string, ip?: string) {
  const admin = initiator;
  const prepared = await ctx.db.tx(async (sql) => {
    let deal = await lockDeal(sql, dealId);
    if (isPayoutFrozen(deal.status)) throw conflict('PAYOUT_FROZEN', 'Payouts are frozen while a dispute or hold is active');
    const dispute = await sql.maybe(`SELECT 1 FROM disputes WHERE deal_id=$1 AND status<>'resolved'`, [deal.id]);
    if (dispute) throw conflict('PAYOUT_FROZEN', 'Payouts are frozen while a dispute is open');
    await assertCreatorCanBePaid(sql, deal.creator_id);
    if (deal.status === 'content_approved' && deal.delivery_mode === 'posted') {
      throw conflict('LIVE_POST_REQUIRED', 'This deal requires a confirmed live post before payout');
    }
    const payment = await sql.maybe<PaymentRow & { creator_payout: number }>(
      `SELECT p.*, fc.creator_payout FROM payments p JOIN fee_calculations fc ON fc.id=p.fee_calculation_id WHERE p.deal_id=$1 AND p.status='succeeded'`,
      [deal.id],
    );
    if (!payment) throw conflict('NOT_FUNDED', 'There is no confirmed payment to pay out from');
    const account = await sql.maybe<{ provider_account_id: string | null; status: string }>(
      `SELECT provider_account_id, status FROM connected_accounts WHERE creator_id=$1 AND provider=$2`,
      [deal.creator_id, ctx.payments.name],
    );
    if (!account || account.status !== 'enabled' || !account.provider_account_id) {
      throw conflict('PAYOUT_ACCOUNT_NOT_READY', "The creator's payout setup is not complete");
    }
    const actor = { userId: admin.id, role: 'admin' as const };
    if (kind === 'admin' && (deal.status === 'content_approved' || deal.status === 'live_post_confirmed')) {
      deal = await transitionDeal(sql, deal, 'release_for_payout', actor, { description: 'Release conditions checked by our team' });
    }
    if (deal.status !== 'payout_pending') throw conflict('INVALID_TRANSITION', 'This deal is not ready for payout');
    const active = await sql.maybe(`SELECT 1 FROM payouts WHERE deal_id=$1 AND status IN ('pending','processing','paid')`, [deal.id]);
    if (active) throw conflict('PAYOUT_EXISTS', 'A payout already exists for this deal');
    const payout = await sql.one<{ id: string; idempotency_key: string; amount: number }>(
      `INSERT INTO payouts (deal_id, creator_id, amount, provider, status, idempotency_key, initiated_by) VALUES ($1,$2,$3,$4,'pending',$5,$6) RETURNING *`,
      [deal.id, deal.creator_id, payment.creator_payout, ctx.payments.name, randomUUID(), admin.id],
    );
    if (kind === 'creator' && (!deal.payout_available_at || deal.payout_available_at.getTime() > Date.now())) {
      throw conflict('CASH_OUT_ON_HOLD', 'Not ready for cash out yet');
    }
    await audit(sql, { id: admin.id, role: admin.role, ip }, kind === 'creator' ? 'payout.cash_out_requested' : 'payout.initiated', 'deal', deal.id, { payoutId: payout.id, amount: payout.amount, reason });
    return { payout, accountRef: account.provider_account_id, deal };
  });

  let result: { providerReference: string; status: 'processing' | 'paid' | 'failed' };
  try {
    result = await ctx.payments.createTransferOrPayout({
      connectedAccountReference: prepared.accountRef,
      amount: prepared.payout.amount,
      currency: 'AED',
      idempotencyKey: prepared.payout.idempotency_key,
      description: `Payout for deal ${prepared.deal.reference}`,
    });
  } catch {
    await ctx.db.sql.exec(`UPDATE payouts SET status='failed', failure_reason='Provider unavailable' WHERE id=$1`, [prepared.payout.id]);
    throw new AppError(503, 'PROVIDER_UNAVAILABLE', 'The payment partner is unavailable. The payout was not created and can be retried.');
  }
  return ctx.db.tx(async (sql) => {
    await sql.exec(`UPDATE payouts SET provider_reference=$2, status=$3 WHERE id=$1`, [prepared.payout.id, result.providerReference, result.status === 'failed' ? 'failed' : 'processing']);
    const deal = await lockDeal(sql, dealId);
    if (result.status !== 'failed') {
      await transitionDeal(sql, deal, 'start_payout', { userId: null, role: 'system' }, { description: 'Payout sent to the payment partner for processing' });
      const parties = await dealParties(sql, deal);
      await notify(ctx, sql, parties.creator_user_id, 'payout_initiated', { reference: deal.reference }, deal.id);
    }
    return { payoutId: prepared.payout.id, status: result.status };
  });
}

export async function payoutOnboarding(ctx: AppContext, user: AuthUser) {
  if (!user.creatorId) throw forbidden();
  if (paymentMode(ctx) === 'unavailable') {
    await ctx.db.sql.exec(
      `INSERT INTO connected_accounts (creator_id, provider, status) VALUES ($1,'none','not_available') ON CONFLICT (creator_id, provider) DO NOTHING`,
      [user.creatorId],
    );
    throw new AppError(503, 'PAYOUTS_NOT_AVAILABLE', 'Payout setup is not available yet. Payouts cannot be activated until setup is complete.');
  }
  const existing = await ctx.db.sql.maybe<{ provider_account_id: string | null }>(
    `SELECT provider_account_id FROM connected_accounts WHERE creator_id=$1 AND provider=$2`,
    [user.creatorId, ctx.payments.name],
  );
  const link = await ctx.payments.createConnectedAccountOnboardingLink({
    creatorId: user.creatorId,
    existingReference: existing?.provider_account_id ?? null,
    returnUrl: `${ctx.cfg.APP_RETURN_URL.replace('checkout/return', 'payout/return')}`,
  });
  await ctx.db.sql.exec(
    `INSERT INTO connected_accounts (creator_id, provider, provider_account_id, status) VALUES ($1,$2,$3,'pending')
     ON CONFLICT (creator_id, provider) DO UPDATE SET provider_account_id=EXCLUDED.provider_account_id`,
    [user.creatorId, ctx.payments.name, link.accountReference],
  );
  return { url: link.url, mode: ctx.payments.mode };
}

export async function payoutAccountStatus(ctx: AppContext, creatorId: string) {
  if (paymentMode(ctx) === 'unavailable') return 'not_available' as const;
  const row = await ctx.db.sql.maybe<{ status: string }>(`SELECT status FROM connected_accounts WHERE creator_id=$1 AND provider=$2`, [creatorId, ctx.payments.name]);
  return (row?.status ?? 'not_started') as 'not_started' | 'pending' | 'enabled' | 'restricted' | 'not_available';
}
