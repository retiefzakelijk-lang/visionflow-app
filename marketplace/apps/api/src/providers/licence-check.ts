/**
 * Automatic trade licence check. A provider looks the licence number up at the licensing authority
 * (or a data vendor) and returns what it found. The service compares that with what the business
 * declared. A full match verifies the business; anything else leaves it for staff, so this code
 * never rejects a business by itself.
 */
export interface LicenceLookupResult {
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
