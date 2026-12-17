import { describe, expect, it } from 'vitest';
import {
  DEFAULT_FEE_SETTINGS,
  FeeConfigError,
  calculateQuote,
  validateFeeSettings,
  type FeeSettings,
} from '../src/fees';
import { applyBasisPoints, formatAED, parseMajorToMinor, splitByBasisPoints } from '../src/money';

const s = (over: Partial<FeeSettings> = {}): FeeSettings => ({ ...DEFAULT_FEE_SETTINGS, ...over });

describe('money', () => {
  it('rounds half up to the nearest fil', () => {
    expect(applyBasisPoints(1, 5000)).toBe(1); // 0.5 -> 1
    expect(applyBasisPoints(1, 4999)).toBe(0);
    expect(applyBasisPoints(12345, 800)).toBe(988); // 987.6 -> 988
    expect(applyBasisPoints(12_000_000_000, 800)).toBe(960_000_000);
  });
  it('splits preserve the whole', () => {
    for (const amt of [1, 7, 9999, 123457]) {
      const [a, b] = splitByBasisPoints(amt, 3333);
      expect(a + b).toBe(amt);
    }
  });
  it('rejects floats', () => {
    expect(() => applyBasisPoints(10.5, 800)).toThrow();
  });
  it('parses user input into minor units', () => {
    expect(parseMajorToMinor('1,200')).toBe(120000);
    expect(parseMajorToMinor('1200.5')).toBe(120050);
    expect(parseMajorToMinor('12.345')).toBeNull();
    expect(parseMajorToMinor('abc')).toBeNull();
  });
  it('formats AED', () => {
    expect(formatAED(120000, { compact: true })).toBe('AED 1,200');
    expect(formatAED(9600)).toBe('AED 96.00');
  });
});

describe('calculateQuote', () => {
  it('business_pays_fee: prototype example AED 1,200 @ 8%', () => {
    const q = calculateQuote(120000, s({ mode: 'business_pays_fee' }));
    expect(q.businessFee).toBe(9600);
    expect(q.businessTotal).toBe(129600);
    expect(q.creatorPayout).toBe(120000);
    expect(q.platformRevenue).toBe(9600);
    expect(q.tax).toBeNull();
  });
  it('default: the fee is inside the price. AED 750 agreed, business pays 750, creator receives 690', () => {
    const q = calculateQuote(75000, s());
    expect(q.feeMode).toBe('creator_pays_fee');
    expect(q.businessFee).toBe(0);
    expect(q.businessTotal).toBe(75000);
    expect(q.creatorFee).toBe(6000);
    expect(q.creatorPayout).toBe(69000);
    expect(q.platformRevenue).toBe(6000);
    expect(q.businessTotal).toBe(q.creatorPayout + q.platformRevenue);
  });
  it('creator_pays_fee: business pays 1,200, creator receives 1,104', () => {
    const q = calculateQuote(120000, s({ mode: 'creator_pays_fee' }));
    expect(q.businessTotal).toBe(120000);
    expect(q.creatorFee).toBe(9600);
    expect(q.creatorPayout).toBe(110400);
  });
  it('split_fee divides the fee exactly', () => {
    const q = calculateQuote(123457, s({ mode: 'split_fee', splitBusinessShareBps: 5000 }));
    const total = applyBasisPoints(123457, 800);
    expect(q.businessFee + q.creatorFee).toBe(total);
    expect(q.businessTotal - q.businessFee).toBe(123457);
  });
  it('platform_absorbs_fee charges nothing', () => {
    const q = calculateQuote(120000, s({ mode: 'platform_absorbs_fee' }));
    expect(q.businessTotal).toBe(120000);
    expect(q.creatorPayout).toBe(120000);
    expect(q.platformRevenue).toBe(0);
    expect(q.commissionBps).toBe(0);
  });
  it('promotion is applied per side', () => {
    const split = s({ mode: 'split_fee' });
    const biz = calculateQuote(100000, split, { business: true, creator: false });
    expect(biz.businessFee).toBe(0);
    expect(biz.businessFeeDiscount).toBe(4000);
    expect(biz.creatorFee).toBe(4000);
    expect(biz.promotion).toEqual({ business: true, creator: false });
    const cre = calculateQuote(100000, split, { business: false, creator: true });
    expect(cre.creatorFee).toBe(0);
    expect(cre.businessFee).toBe(4000);
  });
  it('promotion flag is false when the side had no fee to waive', () => {
    const q = calculateQuote(100000, s({ mode: 'creator_pays_fee' }), { business: true, creator: false });
    expect(q.promotion.business).toBe(false);
    expect(q.businessTotal).toBe(100000);
  });
  it('tax line is absent unless configured', () => {
    expect(calculateQuote(100000, s()).tax).toBeNull();
    const q = calculateQuote(100000, s({ mode: 'business_pays_fee', tax: { enabled: true, rateBps: 500, label: 'VAT (5%) on platform fee' } }));
    expect(q.tax).toEqual({ label: 'VAT (5%) on platform fee', rateBps: 500, amount: 400 });
    expect(q.businessTotal).toBe(100000 + 8000 + 400);
  });
  it('rounding is consistent for awkward prices', () => {
    const q = calculateQuote(33333, s({ mode: 'business_pays_fee' }));
    expect(q.businessFee).toBe(2667); // 2666.64 -> 2667
    expect(Number.isInteger(q.businessTotal)).toBe(true);
  });
  it('rejects non-positive and fractional prices', () => {
    expect(() => calculateQuote(0, s())).toThrow();
    expect(() => calculateQuote(100.5, s())).toThrow();
  });
});

describe('validateFeeSettings', () => {
  it('accepts defaults', () => expect(() => validateFeeSettings(DEFAULT_FEE_SETTINGS)).not.toThrow());
  it('rejects commission outside range', () => {
    expect(() => validateFeeSettings(s({ commissionBps: 1500 }))).toThrow(FeeConfigError);
  });
  it('rejects enabled tax without rate', () => {
    expect(() => validateFeeSettings(s({ tax: { enabled: true, rateBps: 0, label: 'VAT' } }))).toThrow(FeeConfigError);
  });
});
