import { describe, expect, it } from 'vitest';
import { checkDkim, checkDmarc, checkEmailDomain, checkSpf, isValidDomain, spfLookupTerms } from '../src/lib/email-dns';

const levels = (f: { level: string }[]) => f.map((x) => x.level);

describe('SPF', () => {
  it('accepts -all and ~all', () => {
    expect(levels(checkSpf(['v=spf1 include:amazonses.com -all']))).toEqual(['ok']);
    expect(levels(checkSpf(['v=spf1 include:amazonses.com ~all']))).toEqual(['ok']);
  });
  it('fails when missing, duplicated, +all or ?all', () => {
    expect(levels(checkSpf(['google-site-verification=x']))).toEqual(['fail']);
    expect(levels(checkSpf(['v=spf1 -all', 'v=spf1 ~all']))).toEqual(['fail']);
    expect(levels(checkSpf(['v=spf1 +all']))).toEqual(['fail']);
    expect(levels(checkSpf(['v=spf1 all']))).toEqual(['fail']);
    expect(levels(checkSpf(['v=spf1 ?all']))).toEqual(['fail']);
  });
  it('warns without an all term and fails above ten lookups', () => {
    expect(levels(checkSpf(['v=spf1 include:a.example']))).toContain('warn');
    const many = 'v=spf1 ' + Array.from({ length: 11 }, (_, i) => `include:s${i}.example`).join(' ') + ' -all';
    expect(spfLookupTerms(many)).toBe(11);
    expect(levels(checkSpf([many]))).toContain('fail');
  });
});

describe('DKIM', () => {
  it('accepts a key, fails a missing or revoked one', () => {
    expect(levels(checkDkim('resend', ['v=DKIM1; k=rsa; p=MIGfMA0G']))).toEqual(['ok']);
    expect(levels(checkDkim('resend', []))).toEqual(['fail']);
    expect(levels(checkDkim('resend', ['v=DKIM1; p=']))).toEqual(['fail']);
    expect(levels(checkDkim('resend', ['v=DKIM1; t=y; p=MIGf']))).toEqual(['warn']);
  });
});

describe('DMARC', () => {
  it('accepts quarantine with reports', () => {
    expect(levels(checkDmarc(['v=DMARC1; p=quarantine; rua=mailto:d@example.com']))).toEqual(['ok']);
  });
  it('warns on p=none, missing rua and low pct; fails when missing or invalid', () => {
    expect(levels(checkDmarc(['v=DMARC1; p=none']))).toEqual(['warn', 'warn']);
    expect(levels(checkDmarc(['v=DMARC1; p=reject; rua=mailto:a@b.co; pct=50']))).toEqual(['ok', 'warn']);
    expect(levels(checkDmarc([]))).toEqual(['fail']);
    expect(levels(checkDmarc(['v=DMARC1; p=maybe']))).toContain('fail');
    expect(levels(checkDmarc(['v=DMARC1; p=none', 'v=DMARC1; p=reject']))).toEqual(['fail']);
  });
});

describe('checkEmailDomain', () => {
  const zone: Record<string, string[]> = {
    'example.com': ['v=spf1 include:amazonses.com -all'],
    '_dmarc.example.com': ['v=DMARC1; p=reject; rua=mailto:r@example.com'],
    'resend._domainkey.example.com': ['v=DKIM1; p=ABC'],
  };
  const resolve = async (n: string) => zone[n] ?? [];
  it('passes a complete setup', async () => {
    expect((await checkEmailDomain('Example.com', ['resend'], resolve)).every((f) => f.level === 'ok')).toBe(true);
  });
  it('reports every missing record and treats resolver errors as missing', async () => {
    const f = await checkEmailDomain('example.org', ['resend'], async () => {
      throw new Error('ENOTFOUND');
    });
    expect(f.map((x) => x.check + ':' + x.level)).toEqual(['spf:fail', 'dmarc:fail', 'dkim:fail']);
  });
  it('rejects bad domains and selectors without querying', async () => {
    let calls = 0;
    const r = async () => (calls++, []);
    await expect(checkEmailDomain('not a domain', [], r)).rejects.toThrow();
    await expect(checkEmailDomain('example.com', ['a._b'], r)).rejects.toThrow();
    expect(isValidDomain('localhost')).toBe(false);
    expect(calls).toBe(0);
  });
});
