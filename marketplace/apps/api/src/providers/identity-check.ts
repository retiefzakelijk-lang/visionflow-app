import type { AutoDecision } from './licence-check';

/**
 * Automatic identity check: reads an ID document (Emirates ID or passport), runs a liveness check on
 * a live photo or video, and compares the face with the document photo. The service compares the
 * result with what the creator declared and decides. Clear failures are rejected with feedback;
 * anything unclear goes to staff.
 */
export interface IdentityCheckResult {
  /** False when the service cannot handle this document type. */
  covered?: boolean;
  /** The images were readable. False for blur, glare or a cropped document. */
  readable: boolean;
  fullName: string | null;
  dateOfBirth: string | null; // YYYY-MM-DD
  documentExpiresOn: string | null; // YYYY-MM-DD
  /** The service found signs of a forged or edited document. */
  tampered: boolean;
  livenessPassed: boolean;
  /** 0 to 1. */
  faceMatchScore: number | null;
}

export interface IdentityCheckProvider {
  readonly available: boolean;
  readonly name: string;
  check(input: { userId: string; idUploadId: string | null }): Promise<IdentityCheckResult>;
}

export class NoIdentityCheck implements IdentityCheckProvider {
  readonly available = false;
  readonly name = 'none';
  async check(): Promise<IdentityCheckResult> {
    throw new Error('No identity check service is configured');
  }
}

/** At or above this score the face counts as a match. Below the lower bound it counts as a mismatch. */
export const FACE_MATCH_PASS = 0.85;
export const FACE_MATCH_FAIL = 0.5;

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .split(' ')
    .filter(Boolean)
    .sort()
    .join(' ');

const FEEDBACK: Record<string, string> = {
  unreadable: 'We could not read your ID. Retake the photo in good light, with the whole card visible and no glare.',
  tampered: 'The document did not pass our authenticity check. Upload a clear photo of the original document.',
  liveness_failed: 'The live photo check did not pass. Retake it in good light with your face fully visible, without a mask, filter or a photo of a screen.',
  face_mismatch: 'Your face did not match the photo on the ID. Retake the live photo, or upload a document that shows you.',
  document_expired: 'This ID has expired. Upload a valid one.',
  name_differs: 'The name you entered does not match your ID. Enter it exactly as written on the document.',
  dob_differs: 'The date of birth you entered does not match your ID. Enter the date shown on the document.',
  under_age: 'You must be old enough to use the marketplace as a creator.',
};
const NEEDS_STAFF = new Set(['face_uncertain', 'name_missing', 'dob_missing', 'expiry_missing']);

export function decideIdentity(
  declared: { legalName: string; dateOfBirth: string; minimumAge: number },
  r: IdentityCheckResult,
  today = new Date().toISOString().slice(0, 10),
): AutoDecision {
  if (r.covered === false) return { decision: 'staff', feedback: [] };
  const issues: string[] = [];
  if (!r.readable) issues.push('unreadable');
  else {
    if (r.tampered) issues.push('tampered');
    if (!r.livenessPassed) issues.push('liveness_failed');
    if (r.faceMatchScore === null) issues.push('face_uncertain');
    else if (r.faceMatchScore < FACE_MATCH_FAIL) issues.push('face_mismatch');
    else if (r.faceMatchScore < FACE_MATCH_PASS) issues.push('face_uncertain');
    if (!r.documentExpiresOn) issues.push('expiry_missing');
    else if (r.documentExpiresOn < today) issues.push('document_expired');
    if (!r.fullName) issues.push('name_missing');
    else if (norm(r.fullName) !== norm(declared.legalName)) issues.push('name_differs');
    if (!r.dateOfBirth) issues.push('dob_missing');
    else if (r.dateOfBirth !== declared.dateOfBirth) issues.push('dob_differs');
    else {
      const [y, m, d] = r.dateOfBirth.split('-').map(Number) as [number, number, number];
      const t = new Date(today + 'T00:00:00Z');
      let age = t.getUTCFullYear() - y;
      if (t.getUTCMonth() + 1 < m || (t.getUTCMonth() + 1 === m && t.getUTCDate() < d)) age -= 1;
      if (age < declared.minimumAge) issues.push('under_age');
    }
  }
  const rejects = issues.filter((i) => FEEDBACK[i]);
  // A hard failure is rejected even when other fields are unclear, because the person can fix it now.
  if (rejects.length) return { decision: 'reject', feedback: rejects.map((i) => FEEDBACK[i]!) };
  if (issues.some((i) => NEEDS_STAFF.has(i))) return { decision: 'staff', feedback: [] };
  return { decision: 'approve', feedback: [] };
}
