/**
 * Money helpers. ALL amounts are integers in minor units (fils for AED; 1 AED = 100 fils).
 * Never use floating point arithmetic for money.
 *
 * Rounding rule (documented in docs/PAYMENTS_AND_COMPLIANCE.md):
 *   percentage amounts are computed as (amount * basisPoints) / 10_000 and rounded
 *   HALF-UP to the nearest fil. Splits always assign the remainder to the second
 *   party so that parts sum exactly to the whole.
 */

export type Minor = number;

export function assertMinor(value: number, name = 'amount'): asserts value is Minor {
  if (!Number.isSafeInteger(value)) {
    throw new RangeError(`${name} must be a safe integer number of minor units`);
  }
}

/** (amount * bps / 10000) rounded half-up. Works for non-negative amounts. */
export function applyBasisPoints(amount: Minor, bps: number): Minor {
  assertMinor(amount);
  assertMinor(bps, 'bps');
  if (amount < 0 || bps < 0) throw new RangeError('amount and bps must be non-negative');
  // Use BigInt to stay exact for large amounts.
  const product = BigInt(amount) * BigInt(bps);
  const q = product / 10000n;
  const r = product % 10000n;
  return Number(r * 2n >= 10000n ? q + 1n : q);
}

/** Splits `amount` into [first, second] where first = round(amount * firstBps / 10000). */
export function splitByBasisPoints(amount: Minor, firstBps: number): [Minor, Minor] {
  const first = applyBasisPoints(amount, firstBps);
  return [first, amount - first];
}

/** Parse a user-entered major-unit string like "1,200.50" into minor units. Returns null if invalid. */
export function parseMajorToMinor(input: string): Minor | null {
  const cleaned = input.replace(/[,\s]/g, '').replace(/^AED/i, '');
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const [whole, frac = ''] = cleaned.split('.');
  const minor = Number(whole) * 100 + Number(frac.padEnd(2, '0'));
  return Number.isSafeInteger(minor) ? minor : null;
}

export function minorToMajorString(amount: Minor): string {
  const sign = amount < 0 ? '-' : '';
  const abs = Math.abs(amount);
  const whole = Math.floor(abs / 100);
  const frac = abs % 100;
  return `${sign}${whole}.${frac.toString().padStart(2, '0')}`;
}

/**
 * Locale-aware display formatting. Hides ".00" for whole amounts when `compact` is true.
 * Example: formatAED(120000) -> "AED 1,200.00"; formatAED(120000, { compact: true }) -> "AED 1,200".
 */
export function formatAED(
  amount: Minor,
  opts: { compact?: boolean; locale?: string } = {},
): string {
  const locale = opts.locale ?? 'en-AE';
  const showFraction = !(opts.compact && amount % 100 === 0);
  const formatted = new Intl.NumberFormat(locale, {
    minimumFractionDigits: showFraction ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(amount / 100);
  return `AED ${formatted}`;
}

export function formatBps(bps: number): string {
  const pct = bps / 100;
  return `${Number.isInteger(pct) ? pct.toFixed(0) : pct.toString()}%`;
}
