import type { LegalProfileDTO } from '@cm/shared';
/**
 * Shapes of admin endpoints that @cm/shared does not export a DTO for (they are built inline in
 * apps/api/src/routes/admin.ts). Kept narrow: only the fields the console reads.
 */
import type {
  PaymentDTO,
  BusinessProfileDTO,
  DealDetailDTO,
  DealStatus,
  DealSummaryDTO,
  FeeQuote,
  FeeSettings,
  MyCreatorProfileDTO,
  PaymentStatus,
} from '@cm/shared';

export interface AdminNote {
  id: string;
  body: string;
  author: string;
  createdAt: string;
}

export interface AdminDealResponse {
  deal: DealDetailDTO;
  activity: { id: string; type: string; actorRole: string; description: string; fromStatus: DealStatus | null; toStatus: DealStatus | null; createdAt: string }[];
  ledger: { id: string; account: string; direction: 'debit' | 'credit'; amount: number; entryType: string; source: string; createdAt: string }[];
  notes: AdminNote[];
  messages: { id: string; senderRole: string; kind: string; body: string; createdAt: string; reported: boolean }[];
}

export interface CreatorQueueItem extends MyCreatorProfileDTO {
  submittedAt: string | null;
}

export interface BusinessQueueItem extends BusinessProfileDTO {
  tradeLicenceNumber: string | null;
  ownerEmail: string;
  createdAt: string;
}

export interface PermitRow {
  id: string;
  creatorId: string;
  creatorName: string;
  permitNumber: string | null;
  issuingAuthority: string | null;
  expiresOn: string | null;
  status: string;
  reviewNote: string | null;
  hasDocument: boolean;
  isDemo: boolean;
  createdAt: string;
}

export interface ContentRow {
  id: string;
  dealId: string;
  dealReference: string;
  dealStatus: DealStatus;
  version: number;
  status: string;
  platform: string;
  caption: string | null;
  businessName: string;
  creatorName: string;
  flaggedItems: string[];
  fileIds: string[];
  createdAt: string;
}

export interface PaymentDetailResponse {
  id: string;
  dealId: string;
  payment: PaymentDTO;
  attempts: { status: PaymentStatus; provider_status: string | null; source: string; detail: Record<string, unknown>; created_at: string }[];
  events: { event_id: string; type: string; status: string; signature_valid: boolean; error: string | null; attempts: number; received_at: string; processed_at: string | null }[];
  refunds: { id: string; amount: number | string; reason: string; status: string; created_at: string }[];
  quote: FeeQuote | null;
}

export interface PayoutRow {
  id: string;
  dealId: string;
  dealReference: string;
  creatorName: string;
  amount: number;
  status: 'pending' | 'processing' | 'paid' | 'failed' | 'cancelled';
  providerReferenceMasked: string | null;
  failureReason: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PayoutsResponse {
  items: PayoutRow[];
  readyForRelease: { dealId: string; dealReference: string; dealStatus: DealStatus; creatorName: string; payoutAccountStatus: string }[];
  mode: 'sandbox' | 'live' | 'unavailable';
}

export interface ProviderEventRow {
  id: string;
  provider: string;
  event_id: string;
  type: string;
  status: string;
  signature_valid: boolean;
  error: string | null;
  attempts: number;
  received_at: string;
  processed_at: string | null;
}

export interface DisputeRow {
  id: string;
  dealId: string;
  dealReference: string;
  reason: string;
  status: 'open' | 'under_review' | 'resolved';
  openedByRole: string;
  adminOwner: string | null;
  businessName: string;
  creatorName: string;
  outcome: string | null;
  createdAt: string;
}

export interface DisputeDetailResponse {
  dispute: {
    id: string;
    deal_id: string;
    reason: string;
    description: string;
    status: 'open' | 'under_review' | 'resolved';
    status_before: DealStatus | null;
    opened_by_role: string;
    admin_owner_id: string | null;
    outcome: string | null;
    resolution: string | null;
    refund_id: string | null;
    createdAt: string;
    resolvedAt: string | null;
  };
  evidence: { uploadId: string; fileName: string; mimeType: string; createdAt: string }[];
  deal: DealDetailDTO;
}

export interface UserDetailResponse {
  user: {
    id: string;
    email: string;
    fullName: string;
    role: 'business' | 'creator' | 'admin' | 'support';
    status: 'active' | 'restricted' | 'suspended' | 'deleted';
    phone: string | null;
    emailVerified: boolean;
    mfaEnabled: boolean;
    permissions: string[];
    isDemo: boolean;
    createdAt: string;
    deletionRequestedAt: string | null;
  };
  business: (BusinessProfileDTO & { reviewNote: string | null; tradeLicenceNumber: string | null }) | null;
  creator: MyCreatorProfileDTO | null;
  notes: AdminNote[];
  deals: DealSummaryDTO[];
}

export interface TicketRow {
  id: string;
  reference: string;
  subject: string;
  category: string;
  status: 'open' | 'pending_user' | 'escalated' | 'closed';
  dealId: string | null;
  createdAt: string;
  updatedAt: string;
  requester: { id: string; name: string; email: string };
  assignee: { id: string; name: string } | null;
}

export interface TicketDetail extends Omit<TicketRow, 'assignee'> {
  messages: { id: string; authorRole: string; authorName: string; body: string; internal: boolean; createdAt: string }[];
  deal: { id: string; reference: string; status: DealStatus; agreedPrice: number | null } | null;
}

export interface ReviewWorkflowSettings {
  businessReviewWindowHours: number;
  reminderHours: number[];
  autoApproveEnabled: false;
  platformPreReviewRequired: boolean;
  offerExpiryHours: number;
}

export interface SettingsResponse {
  fees: FeeSettings;
  reviewWorkflow: ReviewWorkflowSettings;
  brand: { name: string; supportEmail: string; primaryColor: string; accentColor: string; social: { website: string; instagram: string; tiktok: string; whatsapp: string; x: string } };
  legal: { termsUrl: string; privacyUrl: string; refundPolicyUrl: string; disclosureGuidance: string; companyName: string; companyAddress: string; governingLaw: string; disputeCourts: string; reviewedByLawyer: boolean; [k: string]: unknown };
  compliance: { requirePermitForActivation: boolean; showPermitStatusPublicly: boolean; requireBusinessReviewBeforeOffers: boolean; requireBusinessVerificationToPay: boolean; requireCreatorIdentityForPayout: boolean; minimumCreatorAge: number; requirePhoneVerification: boolean; requireLicenceBeforeOffers: boolean; requireCreatorPhoto: boolean; autoApproveLicenceFromFile: boolean; idDocumentRetentionDays: number; outboundMessageRetentionDays: number };
  contentChecks: { autoDeclineOnRuleFailures: boolean; spellCheck: boolean; blockOnSpelling: boolean; aiAdvisory: boolean };
  payoutRelease: { creatorCashOut: boolean; holdDays: number };
  matching: { aiBriefReading: boolean };
  assistant: { aiAnswers: boolean };
  aiAdvisoryConfigured: boolean;
  featureFlags: Record<string, boolean>;
  featureFlagDetails: { key: string; enabled: boolean; description: string | null }[];
  paymentMode: 'sandbox' | 'live' | 'unavailable';
  provider: string;
}

export interface PromotionRow {
  id: string;
  name: string;
  side: 'business' | 'creator';
  max_participants: number;
  max_deals_per_participant: number;
  starts_at: string;
  ends_at: string;
  active: boolean;
  enrolled: number;
  redemptions: number;
  amount_waived: number | string;
  created_at: string;
}

export interface CategoryRow {
  id: string;
  slug: string;
  name: string;
  position: number;
  active: boolean;
}

export interface TemplateRow {
  type: string;
  title: string;
  body: string;
  updated_at: string;
}

export interface HelpArticleRow {
  id: string;
  slug: string;
  category: 'account' | 'creator_profiles' | 'offers' | 'payments' | 'content' | 'payouts' | 'disputes';
  title: string;
  body: string;
  published: boolean;
  updated_at: string;
}

export interface StaffRow {
  id: string;
  email: string;
  full_name: string;
  role: 'admin' | 'support';
  permissions: string[];
  mfa_enabled: boolean;
  status: string;
}

export interface LegalQueueItem {
  type: 'business' | 'creator';
  id: string;
  name: string;
  isDemo: boolean;
  submittedAt: string;
  legal: Omit<LegalProfileDTO, 'documents'> & { documents: { id: string; kind: string; status: string; uploadedAt: string }[] };
}
