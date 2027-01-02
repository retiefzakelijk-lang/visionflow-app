import { describe, expect, it } from 'vitest';
import { ApiError, errorMessage, mapFieldErrors, toApiError } from './errors';

describe('toApiError', () => {
  it('reads the standard error envelope and keeps extra details', () => {
    const e = toApiError(429, { error: { code: 'RESEND_COOLDOWN', message: 'Wait', retryAfterSeconds: 42 } });
    expect(e.code).toBe('RESEND_COOLDOWN');
    expect(e.message).toBe('Wait');
    expect((e.details as Record<string, unknown>).retryAfterSeconds).toBe(42);
  });

  it('falls back to a friendly message for unknown bodies', () => {
    const e = toApiError(500, 'oops');
    expect(e).toBeInstanceOf(ApiError);
    expect(errorMessage(e).length).toBeGreaterThan(10);
  });
});

describe('error reference', () => {
  it('adds a short reference to internal errors only', () => {
    const e = toApiError(500, { error: { code: 'INTERNAL', message: 'Something went wrong on our side. Please try again.', requestId: '0250c559-4653-413f-b79f-9a828f8770a1' } });
    expect(errorMessage(e)).toBe('Something went wrong on our side. Please try again. Reference: 0250C559.');
    expect(errorMessage(toApiError(409, { error: { code: 'CONFLICT', message: 'Changed.', requestId: '0250c559-4653-413f-b79f-9a828f8770a1' } }))).toBe('Changed.');
  });
  it('ignores a reference that is not shaped like an id', () => {
    const e = toApiError(500, { error: { code: 'INTERNAL', message: 'Oops.', requestId: '<script>alert(1)</script>' } });
    expect(errorMessage(e)).toBe('Oops.');
  });
});

describe('mapFieldErrors', () => {
  it('maps nested API paths and aliases onto form fields', () => {
    const e = toApiError(400, { error: { code: 'VALIDATION', message: 'Invalid', fields: { 'terms.price': 'Too low', 'body.email': 'Bad email', uaeAudienceBps: 'Max 100%', weird: 'Other problem' } } });
    const r = mapFieldErrors(e, ['price', 'email', 'uaePercent'], { uaeAudienceBps: 'uaePercent' });
    expect(r.fields).toEqual({ price: 'Too low', email: 'Bad email', uaePercent: 'Max 100%' });
    expect(r.unmatched).toEqual(['Other problem']);
  });

  it('ignores non-API errors', () => {
    expect(mapFieldErrors(new Error('x'), ['a'])).toEqual({ fields: {}, unmatched: [] });
  });
});
