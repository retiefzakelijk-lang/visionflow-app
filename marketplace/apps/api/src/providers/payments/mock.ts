import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import type { PaymentStatus } from '@cm/shared';
import type { Sql } from '../../db';
import {
  WebhookVerificationError,
  type CheckoutSessionResult,
  type PaymentProvider,
  type ProviderEvent,
  type ProviderEventType,
} from './types';

const SIGNATURE_HEADER = 'x-sandbox-signature';
const TOLERANCE_SECONDS = 300;

/**
 * MockPaymentProvider — SANDBOX ONLY. Simulates a hosted-checkout payment provider:
 *  - checkout happens on a provider-hosted page (/sandbox/checkout/:ref, clearly labelled);
 *  - outcomes are delivered as HMAC-signed webhooks, exactly like a real provider;
 *  - no real money moves. loadConfig() refuses to start with this provider in production.
 */
export class MockPaymentProvider implements PaymentProvider {
  readonly name = 'mock';
  readonly mode = 'sandbox' as const;
  readonly supportedMethods: ('card' | 'apple_pay' | 'google_pay')[] = ['card'];
  readonly walletSupported = false;

  constructor(
    private readonly sql: Sql,
    private readonly webhookSecret: string,
    private readonly publicUrl: string,
  ) {}

  async createCheckoutSession(input: {
    paymentId: string;
    amount: number;
    currency: string;
    description: string;
    idempotencyKey: string;
    returnUrl: string;
  }): Promise<CheckoutSessionResult> {
    const existing = await this.sql.maybe<{ reference: string; status: string }>(
      `SELECT reference, status FROM sandbox_provider_objects WHERE idempotency_key = $1`,
      [`checkout:${input.idempotencyKey}`],
    );
    const reference = existing?.reference ?? `sbx_pay_${randomUUID().replace(/-/g, '')}`;
    if (!existing) {
      await this.sql.exec(
        `INSERT INTO sandbox_provider_objects (reference, kind, amount, currency, status, idempotency_key, metadata)
         VALUES ($1,'payment',$2,$3,'open',$4,$5)`,
        [reference, input.amount, input.currency, `checkout:${input.idempotencyKey}`, {
          paymentId: input.paymentId,
          returnUrl: input.returnUrl,
          description: input.description,
        }],
      );
    }
    return {
      providerReference: reference,
      checkoutUrl: `${this.publicUrl}/sandbox/checkout/${reference}`,
      providerStatus: existing?.status ?? 'open',
      status: 'checkout_created',
    };
  }

  async getPaymentStatus(reference: string): Promise<{ status: PaymentStatus; providerStatus: string }> {
    const obj = await this.sql.maybe<{ status: string }>(
      `SELECT status FROM sandbox_provider_objects WHERE reference = $1 AND kind = 'payment'`,
      [reference],
    );
    const providerStatus = obj?.status ?? 'unknown';
    const map: Record<string, PaymentStatus> = {
      open: 'checkout_created',
      succeeded: 'succeeded',
      failed: 'failed',
      cancelled: 'cancelled',
      refunded: 'refunded',
      partially_refunded: 'partially_refunded',
    };
    return { status: map[providerStatus] ?? 'processing', providerStatus };
  }

  sign(body: string, timestamp = Math.floor(Date.now() / 1000)): string {
    const sig = createHmac('sha256', this.webhookSecret).update(`${timestamp}.${body}`).digest('hex');
    return `t=${timestamp},v1=${sig}`;
  }

  /** Builds a signed webhook request (used by the sandbox pages and tests). */
  buildEvent(type: ProviderEventType, objectReference: string, extra: Record<string, unknown> = {}) {
    const body = JSON.stringify({
      id: `evt_${randomUUID().replace(/-/g, '')}`,
      type,
      created: Math.floor(Date.now() / 1000),
      data: { object: { reference: objectReference, status: extra.status ?? type.split('.')[1], ...extra } },
    });
    return { body, headers: { 'content-type': 'application/json', [SIGNATURE_HEADER]: this.sign(body) } };
  }

  verifyWebhook(rawBody: Buffer, headers: Record<string, string | string[] | undefined>): ProviderEvent {
    const header = headers[SIGNATURE_HEADER];
    if (typeof header !== 'string') throw new WebhookVerificationError('Missing signature header');
    const parts = Object.fromEntries(header.split(',').map((kv) => kv.split('=') as [string, string]));
    const t = Number(parts.t);
    if (!parts.v1 || !Number.isFinite(t)) throw new WebhookVerificationError('Malformed signature header');
    if (Math.abs(Date.now() / 1000 - t) > TOLERANCE_SECONDS) throw new WebhookVerificationError('Signature timestamp outside tolerance');
    const expected = Buffer.from(createHmac('sha256', this.webhookSecret).update(`${t}.${rawBody.toString('utf8')}`).digest('hex'));
    const given = Buffer.from(parts.v1);
    if (expected.length !== given.length || !timingSafeEqual(expected, given)) {
      throw new WebhookVerificationError('Invalid signature');
    }
    let parsed: { id: string; type: ProviderEventType; data: { object: Record<string, unknown> } };
    try {
      parsed = JSON.parse(rawBody.toString('utf8'));
    } catch {
      throw new WebhookVerificationError('Invalid JSON');
    }
    const obj = parsed.data?.object ?? {};
    return {
      eventId: parsed.id,
      type: parsed.type,
      objectReference: String(obj.reference),
      providerStatus: String(obj.status ?? ''),
      amount: typeof obj.amount === 'number' ? obj.amount : undefined,
      currency: typeof obj.currency === 'string' ? obj.currency : undefined,
      failureReason: typeof obj.failure_reason === 'string' ? obj.failure_reason : undefined,
      raw: parsed,
    };
  }

  async createRefund(input: {
    providerPaymentReference: string;
    amount: number;
    currency: string;
    idempotencyKey: string;
    reason: string;
  }) {
    const existing = await this.sql.maybe<{ reference: string; status: string }>(
      `SELECT reference, status FROM sandbox_provider_objects WHERE idempotency_key = $1`,
      [`refund:${input.idempotencyKey}`],
    );
    if (existing) return { providerReference: existing.reference, status: existing.status as 'succeeded' };
    const pay = await this.sql.maybe<{ amount: number; status: string }>(
      `SELECT amount, status FROM sandbox_provider_objects WHERE reference = $1 AND kind='payment'`,
      [input.providerPaymentReference],
    );
    if (!pay || !['succeeded', 'partially_refunded'].includes(pay.status)) {
      return { providerReference: `sbx_re_failed_${randomUUID().slice(0, 8)}`, status: 'failed' as const };
    }
    const refunded = await this.sql.one<{ total: number }>(
      `SELECT COALESCE(SUM(amount),0)::bigint AS total FROM sandbox_provider_objects WHERE kind='refund' AND parent_reference=$1 AND status='succeeded'`,
      [input.providerPaymentReference],
    );
    if (refunded.total + input.amount > pay.amount) {
      return { providerReference: `sbx_re_failed_${randomUUID().slice(0, 8)}`, status: 'failed' as const };
    }
    const reference = `sbx_re_${randomUUID().replace(/-/g, '')}`;
    await this.sql.exec(
      `INSERT INTO sandbox_provider_objects (reference, kind, amount, currency, status, idempotency_key, parent_reference, metadata)
       VALUES ($1,'refund',$2,$3,'succeeded',$4,$5,$6)`,
      [reference, input.amount, input.currency, `refund:${input.idempotencyKey}`, input.providerPaymentReference, { reason: input.reason }],
    );
    const newStatus = refunded.total + input.amount === pay.amount ? 'refunded' : 'partially_refunded';
    await this.sql.exec(`UPDATE sandbox_provider_objects SET status=$2, updated_at=now() WHERE reference=$1`, [
      input.providerPaymentReference,
      newStatus,
    ]);
    return { providerReference: reference, status: 'succeeded' as const };
  }

  async createTransferOrPayout(input: {
    connectedAccountReference: string;
    amount: number;
    currency: string;
    idempotencyKey: string;
    description: string;
  }) {
    const existing = await this.sql.maybe<{ reference: string; status: string }>(
      `SELECT reference, status FROM sandbox_provider_objects WHERE idempotency_key = $1`,
      [`payout:${input.idempotencyKey}`],
    );
    if (existing) return { providerReference: existing.reference, status: existing.status as 'processing' };
    const reference = `sbx_po_${randomUUID().replace(/-/g, '')}`;
    await this.sql.exec(
      `INSERT INTO sandbox_provider_objects (reference, kind, amount, currency, status, idempotency_key, parent_reference, metadata)
       VALUES ($1,'payout',$2,$3,'processing',$4,$5,$6)`,
      [reference, input.amount, input.currency, `payout:${input.idempotencyKey}`, input.connectedAccountReference, { description: input.description }],
    );
    return { providerReference: reference, status: 'processing' as const };
  }

  async getConnectedAccountStatus(reference: string) {
    const obj = await this.sql.maybe<{ status: string }>(
      `SELECT status FROM sandbox_provider_objects WHERE reference=$1 AND kind='account'`,
      [reference],
    );
    return (obj?.status ?? 'pending') as 'pending' | 'enabled' | 'restricted';
  }

  async createConnectedAccountOnboardingLink(input: { creatorId: string; existingReference: string | null; returnUrl: string }) {
    let reference = input.existingReference;
    if (!reference) {
      reference = `sbx_acct_${randomUUID().replace(/-/g, '')}`;
      await this.sql.exec(
        `INSERT INTO sandbox_provider_objects (reference, kind, status, metadata) VALUES ($1,'account','pending',$2)`,
        [reference, { creatorId: input.creatorId, returnUrl: input.returnUrl }],
      );
    }
    return { accountReference: reference, url: `${this.publicUrl}/sandbox/onboarding/${reference}` };
  }
}
