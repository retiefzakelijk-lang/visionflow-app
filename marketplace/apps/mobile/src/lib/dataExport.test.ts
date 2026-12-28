import { describe, expect, it } from 'vitest';
import { canRequestExport, exportToShareText } from './dataExport';

describe('data export helpers', () => {
  it('needs a password before asking', () => {
    expect(canRequestExport('')).toBe(false);
    expect(canRequestExport('x'.repeat(201))).toBe(false);
    expect(canRequestExport('a long demo password')).toBe(true);
  });
  it('formats an object as readable JSON', () => {
    expect(exportToShareText({ account: { email: 'demo@example.com' } })).toContain('\n  "account"');
  });
  it('rejects anything that is not an object', () => {
    expect(() => exportToShareText(null)).toThrow();
    expect(() => exportToShareText([1])).toThrow();
    expect(() => exportToShareText('text')).toThrow();
  });
});
