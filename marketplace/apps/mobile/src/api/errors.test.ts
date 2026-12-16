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
