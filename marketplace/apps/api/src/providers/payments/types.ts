import type { PaymentStatus } from '@cm/shared';

export class ProviderUnavailableError extends Error {}
export class WebhookVerificationError extends Error {}

export type ProviderEventType =
  | 'payment.processing'
  | 'payment.requires_action'
  | 'payment.succeeded'
  | 'payment.failed'
  | 'payment.cancelled'
  | 'refund.succeeded'
  | 'refund.failed'
  | 'payout.paid'
  | 'payout.failed'
  | 'account.updated';

export interface ProviderEvent {
  eventId: string;
  type: ProviderEventType;
  /** Provider reference of the payment / refund / payout / account the event is about. */
  objectReference: string;
  providerStatus: string;
  amount?: number;
  currency?: string;
  failureReason?: string;
  raw: unknown;
}

export interface CheckoutSessionResult {
  providerReference: string;
  checkoutUrl: string;
  providerStatus: string;
  status: PaymentStatus;
}

/**
 * Payment provider abstraction (spec §10.1). The marketplace never holds funds itself:
 * every money movement is an instruction to an approved, licensed provider.
 */
export interface PaymentProvider {
  readonly name: string;
  readonly mode: 'sandbox' | 'live';
  readonly supportedMethods: ('card' | 'apple_pay' | 'google_pay')[];
  /** Whether the provider exposes a creator wallet/balance concept. */
  readonly walletSupported: boolean;

  createCheckoutSession(input: {
    paymentId: string;
    amount: number;
    currency: string;
    description: string;
    idempotencyKey: string;
    returnUrl: string;
  }): Promise<CheckoutSessionResult>;

  getPaymentStatus(providerReference: string): Promise<{ status: PaymentStatus; providerStatus: string }>;

  /** Throws WebhookVerificationError if the signature or timestamp is invalid. */
  verifyWebhook(rawBody: Buffer, headers: Record<string, string | string[] | undefined>): ProviderEvent;

  createRefund(input: {
    providerPaymentReference: string;
    amount: number;
    currency: string;
    idempotencyKey: string;
    reason: string;
  }): Promise<{ providerReference: string; status: 'pending' | 'succeeded' | 'failed' }>;

  createTransferOrPayout(input: {
    connectedAccountReference: string;
    amount: number;
    currency: string;
    idempotencyKey: string;
    description: string;
  }): Promise<{ providerReference: string; status: 'processing' | 'paid' | 'failed' }>;

  getConnectedAccountStatus(reference: string): Promise<'pending' | 'enabled' | 'restricted'>;

  createConnectedAccountOnboardingLink(input: {
    creatorId: string;
    existingReference: string | null;
    returnUrl: string;
  }): Promise<{ accountReference: string; url: string }>;
}

/** Status mapping table: provider status strings -> internal status (original is always kept). */
export const PAYMENT_EVENT_STATUS: Partial<Record<ProviderEventType, PaymentStatus>> = {
  'payment.processing': 'processing',
  'payment.requires_action': 'requires_action',
  'payment.succeeded': 'succeeded',
  'payment.failed': 'failed',
  'payment.cancelled': 'cancelled',
};
