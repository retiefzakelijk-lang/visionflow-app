import { describe, expect, it } from 'vitest';
import { classifyPayment, newIdempotencyKey } from './payment';

describe('classifyPayment', () => {
  it('reports funded only from the server deal status', () => {
    expect(classifyPayment('payment_funded', 'succeeded')).toBe('funded');
    expect(classifyPayment('in_progress', 'succeeded')).toBe('funded');
    // A "succeeded" payment row alone is not enough while the deal is still unpaid.
    expect(classifyPayment('accepted_pending_payment', 'succeeded')).toBe('pending');
  });

  it('surfaces failed, cancelled and action-required payments', () => {
    expect(classifyPayment('accepted_pending_payment', 'failed')).toBe('failed');
    expect(classifyPayment('accepted_pending_payment', 'cancelled')).toBe('cancelled');
    expect(classifyPayment('accepted_pending_payment', 'requires_action')).toBe('requires_action');
    expect(classifyPayment('accepted_pending_payment', 'processing')).toBe('pending');
    expect(classifyPayment('accepted_pending_payment', null)).toBe('pending');
  });
});

describe('newIdempotencyKey', () => {
  it('is unique per call', () => {
    const keys = new Set(Array.from({ length: 50 }, () => newIdempotencyKey()));
    expect(keys.size).toBe(50);
  });
});
