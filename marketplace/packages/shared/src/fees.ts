import { applyBasisPoints, assertMinor, splitByBasisPoints, type Minor } from './money';
import { CURRENCY } from './constants';

/**
 * Fee policy. Exactly ONE mode is active at a time (configured in platform_settings by an admin).
 *  - creator_pays_fee:     DEFAULT. The fee is included in the deal price: the business pays the
 *                          deal price and the creator receives the price minus the fee.
 *  - business_pays_fee:    business pays deal price + platform fee; creator receives full deal price.
 *  - split_fee:            fee divided by `splitBusinessShareBps` (business) / remainder (creator).
 *  - platform_absorbs_fee: nobody pays a fee (free tier / promotional waiver for everyone).
 */
export const FEE_MODES = [
  'business_pays_fee',
  'creator_pays_fee',
  'split_fee',
  'platform_absorbs_fee',
] as const;
export type FeeMode = (typeof FEE_MODES)[number];

export interface TaxSettings {
  enabled: boolean;
  /** e.g. 500 = 5% */
  rateBps: number;
  /** Shown in checkout, e.g. "VAT (5%) on platform fee". Only shown when enabled. */
  label: string;
}

export interface FeeSettings {
  mode: FeeMode;
  commissionBps: number;
  /** Only used when mode = split_fee. Share of the fee paid by the business, in bps of the fee. */
  splitBusinessShareBps: number;
  /** Admin-configured guardrails. The business plan allows 5–10%. */
  minCommissionBps: number;
  maxCommissionBps: number;
  /** Minimum / maximum deal price accepted by the platform, minor units. */
  minDealPrice: Minor;
  maxDealPrice: Minor;
  tax: TaxSettings;
}

export const DEFAULT_FEE_SETTINGS: FeeSettings = {
  mode: 'creator_pays_fee',
  commissionBps: 800,
  splitBusinessShareBps: 5000,
  minCommissionBps: 500,
  maxCommissionBps: 1000,
  minDealPrice: 10_000, // AED 100
  maxDealPrice: 50_000_000, // AED 500,000
  tax: { enabled: false, rateBps: 0, label: 'VAT' },
};

export interface PromotionEligibility {
  /** Business side fee waived (e.g. first-100 businesses promotion). */
  business: boolean;
  creator: boolean;
  businessPromotionId?: string | null;
  creatorPromotionId?: string | null;
}

export const NO_PROMOTION: PromotionEligibility = { business: false, creator: false };

export interface FeeQuote {
  currency: typeof CURRENCY;
  feeMode: FeeMode;
  commissionBps: number;
  dealPrice: Minor;
  businessFeeGross: Minor;
  businessFeeDiscount: Minor;
  businessFee: Minor;
  creatorFeeGross: Minor;
  creatorFeeDiscount: Minor;
  creatorFee: Minor;
  /** Present only when tax is enabled AND there is something to tax. */
  tax: { label: string; rateBps: number; amount: Minor } | null;
  /** What the business pays now. */
  businessTotal: Minor;
  /** What the creator receives before any provider/payout deductions. */
  creatorPayout: Minor;
  /** Platform commission revenue (excluding tax). */
  platformRevenue: Minor;
  promotion: { business: boolean; creator: boolean };
}

export class FeeConfigError extends Error {}

export function validateFeeSettings(s: FeeSettings): void {
  if (!(FEE_MODES as readonly string[]).includes(s.mode)) throw new FeeConfigError('Unknown fee mode');
  for (const [k, v] of Object.entries({
    commissionBps: s.commissionBps,
    splitBusinessShareBps: s.splitBusinessShareBps,
    minCommissionBps: s.minCommissionBps,
    maxCommissionBps: s.maxCommissionBps,
  })) {
    if (!Number.isInteger(v) || v < 0 || v > 10000) throw new FeeConfigError(`${k} must be 0–10000 bps`);
  }
  if (s.minCommissionBps > s.maxCommissionBps) throw new FeeConfigError('min commission > max commission');
  if (s.mode !== 'platform_absorbs_fee' &&
      (s.commissionBps < s.minCommissionBps || s.commissionBps > s.maxCommissionBps)) {
    throw new FeeConfigError('Commission outside configured range');
  }
  if (s.tax.enabled && (!Number.isInteger(s.tax.rateBps) || s.tax.rateBps <= 0)) {
    throw new FeeConfigError('Enabled tax needs a positive rate');
  }
  if (s.minDealPrice <= 0 || s.maxDealPrice < s.minDealPrice) throw new FeeConfigError('Invalid deal price limits');
}

/**
 * Compute a full quote. This is the ONLY place fee arithmetic happens.
 * The server calls it; clients only display what the server returns.
 */
export function calculateQuote(
  dealPrice: Minor,
  settings: FeeSettings,
  promotion: PromotionEligibility = NO_PROMOTION,
): FeeQuote {
  assertMinor(dealPrice, 'dealPrice');
  if (dealPrice <= 0) throw new RangeError('dealPrice must be positive');

  let businessFeeGross = 0;
  let creatorFeeGross = 0;
  const totalFee = settings.mode === 'platform_absorbs_fee' ? 0 : applyBasisPoints(dealPrice, settings.commissionBps);

  switch (settings.mode) {
    case 'business_pays_fee':
      businessFeeGross = totalFee;
      break;
    case 'creator_pays_fee':
      creatorFeeGross = totalFee;
      break;
    case 'split_fee': {
      const [b, c] = splitByBasisPoints(totalFee, settings.splitBusinessShareBps);
      businessFeeGross = b;
      creatorFeeGross = c;
      break;
    }
    case 'platform_absorbs_fee':
      break;
  }

  const businessFeeDiscount = promotion.business ? businessFeeGross : 0;
  const creatorFeeDiscount = promotion.creator ? creatorFeeGross : 0;
  const businessFee = businessFeeGross - businessFeeDiscount;
  const creatorFee = creatorFeeGross - creatorFeeDiscount;

  let tax: FeeQuote['tax'] = null;
  if (settings.tax.enabled && businessFee > 0) {
    tax = {
      label: settings.tax.label,
      rateBps: settings.tax.rateBps,
      amount: applyBasisPoints(businessFee, settings.tax.rateBps),
    };
  }

  return {
    currency: CURRENCY,
    feeMode: settings.mode,
    commissionBps: settings.mode === 'platform_absorbs_fee' ? 0 : settings.commissionBps,
    dealPrice,
    businessFeeGross,
    businessFeeDiscount,
    businessFee,
    creatorFeeGross,
    creatorFeeDiscount,
    creatorFee,
    tax,
    businessTotal: dealPrice + businessFee + (tax?.amount ?? 0),
    creatorPayout: dealPrice - creatorFee,
    platformRevenue: businessFee + creatorFee,
    promotion: { business: promotion.business && businessFeeGross > 0, creator: promotion.creator && creatorFeeGross > 0 },
  };
}

export function isDealPriceAllowed(price: Minor, settings: FeeSettings): boolean {
  return Number.isSafeInteger(price) && price >= settings.minDealPrice && price <= settings.maxDealPrice;
}

export const FEE_MODE_EXPLANATIONS: Record<FeeMode, { business: string; creator: string }> = {
  business_pays_fee: {
    business: 'The platform fee is added to the agreed price.',
    creator: 'You receive the full agreed price. The business pays the platform fee.',
  },
  creator_pays_fee: {
    business: 'You pay the agreed price. The platform fee is included in it, and nothing is added at checkout.',
    creator: 'The platform fee is included in the agreed price. You receive the rest.',
  },
  split_fee: {
    business: 'The platform fee is shared between you and the creator.',
    creator: 'The platform fee is shared between you and the business.',
  },
  platform_absorbs_fee: {
    business: 'No platform fee applies to this deal.',
    creator: 'No platform fee applies to this deal.',
  },
};
