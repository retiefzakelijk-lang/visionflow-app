import { describe, expect, it } from 'vitest';
import { supportReference } from '../src/error-reference';

describe('supportReference', () => {
  it('returns the first 8 characters, upper case, for an internal error', () => {
    expect(supportReference('INTERNAL', '3f2a9c1e-1111-4222-8333-444455556666')).toBe('3F2A9C1E');
  });
  it('is empty for other error codes', () => {
    expect(supportReference('NOT_FOUND', '3f2a9c1e-1111-4222-8333-444455556666')).toBe('');
  });
  it('is empty for a malformed or missing id (no markup or long text is shown)', () => {
    expect(supportReference('INTERNAL', '<script>alert(1)</script>')).toBe('');
    expect(supportReference('INTERNAL', 'abc')).toBe('');
    expect(supportReference('INTERNAL', undefined)).toBe('');
    expect(supportReference('INTERNAL', 12345678)).toBe('');
  });
});
