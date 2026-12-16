import { progressIndex, type DealStatus, type PaymentStatus } from '@cm/shared';

export type PaymentOutcome = 'funded' | 'failed' | 'cancelled' | 'requires_action' | 'pending';

/**
 * Decides what the checkout screen shows after returning from hosted checkout.
 * Success comes ONLY from the server's deal status (payment_funded or later on the happy path),
 * never from the redirect itself.
 */
export function classifyPayment(dealStatus: DealStatus, paymentStatus: PaymentStatus | null | undefined): PaymentOutcome {
  if (progressIndex(dealStatus) >= progressIndex('payment_funded')) return 'funded';
  if (paymentStatus === 'failed') return 'failed';
  if (paymentStatus === 'cancelled') return 'cancelled';
  if (paymentStatus === 'requires_action') return 'requires_action';
  return 'pending';
}

export const PAYMENT_POLL_INTERVAL_MS = 2000;
export const PAYMENT_POLL_TIMEOUT_MS = 90_000;

/** Random key for POST checkout idempotency. Not a secret; uniqueness is what matters. */
export function newIdempotencyKey(): string {
  const c = (globalThis as { crypto?: { getRandomValues?: (a: Uint8Array) => Uint8Array; randomUUID?: () => string } }).crypto;
  if (c?.randomUUID) return c.randomUUID();
  const bytes = new Uint8Array(16);
  if (c?.getRandomValues) c.getRandomValues(bytes);
  else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `ck-${Date.now().toString(36)}-${hex}`;
}
