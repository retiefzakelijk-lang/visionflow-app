import { DEFAULT_FEE_SETTINGS, validateFeeSettings, type FeeSettings } from '@cm/shared';
import type { Sql } from '../db';

export interface ReviewWorkflowSettings {
  businessReviewWindowHours: number;
  reminderHours: number[];
  autoApproveEnabled: false;
  platformPreReviewRequired: boolean;
  offerExpiryHours: number;
}

export interface BrandSettings { name: string; supportEmail: string; primaryColor: string; accentColor: string; social: { website: string; instagram: string; tiktok: string; whatsapp: string; x: string } }
export interface LegalSettings {
  termsUrl: string; privacyUrl: string; refundPolicyUrl: string; disclosureGuidance: string;
  /** Shown in the legal documents. The apps show a "draft" notice until reviewedByLawyer is true. */
  companyName: string; companyAddress: string; governingLaw: string; disputeCourts: string; reviewedByLawyer: boolean;
}
/** How often we contact people beyond what they asked for. Marketing email also needs their consent. */
export interface EngagementSettings {
  marketingEmailsPerWeek: number;
  matchPushesPerWeek: number;
  /** A business must score at least this (0 to 100) to trigger a "good match" push. */
  matchMinScore: number;
}

export interface ComplianceSettings {
  requirePermitForActivation: boolean;
  showPermitStatusPublicly: boolean;
  requireBusinessReviewBeforeOffers: boolean;
  /** A business must have its trade licence verified by staff before it can pay for a deal. */
  requireBusinessVerificationToPay: boolean;
  /** A creator must have their identity verified by staff before a payout can start. */
  requireCreatorIdentityForPayout: boolean;
  minimumCreatorAge: number;
  /** Email and mobile number must both be verified before offers can be sent or a profile submitted. */
  requirePhoneVerification: boolean;
  /** A business must submit its trade licence before it can send offers. */
  requireLicenceBeforeOffers: boolean;
  /** A creator must upload a profile photo before submitting their profile. */
  requireCreatorPhoto: boolean;
  /** Approve a business when its licence file matches what it typed. The licence is not checked at the authority. */
  autoApproveLicenceFromFile: boolean;
  /** Days after upload, once decided, that an ID document file is deleted. Only the outcome is kept. Set with a lawyer. */
  idDocumentRetentionDays: number;
  /** Days after sending that a record in the outgoing message log (email, SMS, push) is deleted. 0 keeps records. Set with a lawyer. */
  outboundMessageRetentionDays: number;
}

export interface ContentCheckSettings {
  /** Send a submission back to the creator when an objective rule fails (missing tag, too long...). */
  autoDeclineOnRuleFailures: boolean;
  spellCheck: boolean;
  /** Spelling is advisory unless this is on. */
  blockOnSpelling: boolean;
  /** Ask the AI advisory provider for notes. Advisory only; it never approves or declines. */
  aiAdvisory: boolean;
}
export interface PayoutReleaseSettings {
  /** Let the creator start the payout themselves once the hold ends. */
  creatorCashOut: boolean;
  /** Days between approval (or a confirmed live post) and cash out becoming available. */
  holdDays: number;
}

export interface MatchingSettings {
  /** Let an AI model help read a business's brief. It never ranks creators; ranking follows the published rules. */
  aiBriefReading: boolean;
}

export interface AssistantSettings {
  /** Let an AI model write the help assistant's answers from our help articles and the person's own account. */
  aiAnswers: boolean;
}

const DEFAULTS = {
  fees: DEFAULT_FEE_SETTINGS,
  review_workflow: {
    businessReviewWindowHours: 72,
    reminderHours: [24, 48],
    autoApproveEnabled: false,
    platformPreReviewRequired: false,
    offerExpiryHours: 72,
  } as ReviewWorkflowSettings,
  brand: { name: 'Zinfluence', supportEmail: 'support@example.com', primaryColor: '#102B46', accentColor: '#FF6B52', social: { website: '', instagram: '', tiktok: '', whatsapp: '', x: '' } } as BrandSettings,
  legal: {
    termsUrl: 'https://example.com/terms',
    privacyUrl: 'https://example.com/privacy',
    refundPolicyUrl: 'https://example.com/refunds',
    disclosureGuidance: '',
    companyName: '', companyAddress: '', governingLaw: '', disputeCourts: '', reviewedByLawyer: false,
  } as LegalSettings,
  content_checks: { autoDeclineOnRuleFailures: true, spellCheck: true, blockOnSpelling: false, aiAdvisory: false } as ContentCheckSettings,
  payout_release: { creatorCashOut: true, holdDays: 1 } as PayoutReleaseSettings,
  matching: { aiBriefReading: false } as MatchingSettings,
  engagement: { marketingEmailsPerWeek: 2, matchPushesPerWeek: 3, matchMinScore: 70 } as EngagementSettings,
  assistant: { aiAnswers: false } as AssistantSettings,
  compliance: { requirePermitForActivation: false, showPermitStatusPublicly: true, requireBusinessReviewBeforeOffers: false, requireBusinessVerificationToPay: true, requireCreatorIdentityForPayout: true, minimumCreatorAge: 18, requirePhoneVerification: false, requireLicenceBeforeOffers: true, requireCreatorPhoto: true, autoApproveLicenceFromFile: true, idDocumentRetentionDays: 30, outboundMessageRetentionDays: 0 } as ComplianceSettings,
};
type Key = keyof typeof DEFAULTS;

export async function getSetting<K extends Key>(sql: Sql, key: K): Promise<(typeof DEFAULTS)[K]> {
  const row = await sql.maybe<{ value: unknown }>(`SELECT value FROM platform_settings WHERE key=$1`, [key]);
  return { ...DEFAULTS[key], ...((row?.value as object) ?? {}) } as (typeof DEFAULTS)[K];
}

export async function getFeeSettings(sql: Sql): Promise<FeeSettings> {
  const s = await getSetting(sql, 'fees');
  validateFeeSettings(s);
  return s;
}

export async function setSetting(sql: Sql, key: Key, value: unknown, userId: string) {
  await sql.exec(
    `INSERT INTO platform_settings (key, value, updated_by, updated_at) VALUES ($1,$2,$3,now())
     ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value, updated_by=EXCLUDED.updated_by, updated_at=now()`,
    [key, JSON.stringify(value), userId],
  );
}

export async function getFeatureFlags(sql: Sql): Promise<Record<string, boolean>> {
  const rows = await sql.many<{ key: string; enabled: boolean }>(`SELECT key, enabled FROM feature_flags`);
  return Object.fromEntries(rows.map((r) => [r.key, r.enabled]));
}
