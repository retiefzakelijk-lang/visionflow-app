/**
 * Automatic trade licence check. A provider looks the licence number up at the licensing authority
 * (or a data vendor) and returns what it found. The service compares that with what the business
 * declared. A full match verifies the business; anything else leaves it for staff, so this code
 * never rejects a business by itself.
 */
export interface LicenceLookupResult {
  /** False when this service does not cover the licence's authority. The business then goes to staff. */
  covered?: boolean;
  /** True only when the authority confirms the licence exists. */
  found: boolean;
  /** Licence is active at the authority. */
  active: boolean;
  tradeName: string | null;
  expiresOn: string | null; // YYYY-MM-DD
}

export interface LicenceCheckProvider {
  /** False when no lookup service is configured; every submission then goes to staff. */
  readonly available: boolean;
  readonly name: string;
  lookup(input: { licenceNumber: string; authority: string }): Promise<LicenceLookupResult>;
}

/** Default: no lookup service connected. */
export class NoLicenceCheck implements LicenceCheckProvider {
  readonly available = false;
  readonly name = 'none';
  async lookup(): Promise<LicenceLookupResult> {
    throw new Error('No licence check service is configured');
  }
}

const normName = (s: string) =>
  s
    .toLowerCase()
    .replace(/\b(l\.?l\.?c|fz[- ]?llc|f\.?z\.?e|fze|ltd|limited|llc|est|establishment|\(sample\))\b\.?/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

export interface LicenceDeclared {
  legalName: string;
  licenceNumber: string;
  expiresOn: string;
}

/** Why a lookup did not match, or an empty list when everything agrees. */
export function compareLicence(declared: LicenceDeclared, found: LicenceLookupResult, today = new Date().toISOString().slice(0, 10)): string[] {
  const issues: string[] = [];
  if (found.covered === false) return ['not_covered'];
  if (!found.found) return ['licence_not_found'];
  if (!found.active) issues.push('licence_not_active');
  if (!found.expiresOn) issues.push('expiry_missing');
  else {
    if (found.expiresOn < today) issues.push('licence_expired');
    if (found.expiresOn !== declared.expiresOn) issues.push('expiry_differs');
  }
  if (!found.tradeName) issues.push('name_missing');
  else if (normName(found.tradeName) !== normName(declared.legalName)) issues.push('name_differs');
  return issues;
}

export interface AutoDecision {
  decision: 'approve' | 'reject' | 'staff';
  /** What the person did wrong and how to fix it. Empty when approved. */
  feedback: string[];
}

const LICENCE_FEEDBACK: Record<string, string> = {
  licence_not_found: 'We could not find this licence number at the licensing authority. Check the number and the authority, then submit again.',
  licence_not_active: 'The licensing authority shows this licence as not active. Renew or reactivate it, then submit again.',
  licence_expired: 'This licence has expired. Upload your renewed licence.',
  expiry_differs: 'The expiry date you entered does not match the licensing authority. Enter the date shown on your licence.',
  name_differs: 'The business name you entered does not match the name on the licence. Enter it exactly as written on the licence.',
};

/**
 * Turns the comparison into a decision. Clear rule failures are rejected with feedback. Anything
 * the service cannot judge (no coverage, outage, missing fields) goes to staff instead.
 */
export function decideLicence(issues: string[]): AutoDecision {
  if (!issues.length) return { decision: 'approve', feedback: [] };
  if (issues.some((i) => !LICENCE_FEEDBACK[i])) return { decision: 'staff', feedback: [] };
  return { decision: 'reject', feedback: issues.map((i) => LICENCE_FEEDBACK[i]!) };
}
