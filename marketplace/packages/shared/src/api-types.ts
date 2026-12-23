import type { AudienceGroup, TargetMarket } from './matching';
import type { AutomatedCheckReport } from './content-checks';
import type { PostLinkCheck } from './post-links';
/**
 * Response DTOs returned by the API. These are the contract between apps/api and the
 * mobile app / admin console. All money fields are integer minor units (fils).
 * All timestamps are ISO-8601 strings.
 */
import type {
  BusinessStatus,
  CreatorStatus,
  DeliverableType,
  DeliveryMode,
  DisputeOutcome,
  DisputeReason,
  MetricSource,
  NotificationType,
  PaymentStatus,
  PermitStatus,
  Platform,
  UserRole,
  UserStatus,
} from './constants';
import type { DealAction, DealListGroup, DealStatus } from './deal-state-machine';
import type { FeeQuote } from './fees';
import type { OfferVersionStatus } from './offers';
import type { OfferTerms } from './schemas';
import type { ChecklistItem } from './checklist';

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    /** Field-level validation errors: path -> message */
    fields?: Record<string, string>;
  };
}

export interface Page<T> {
  items: T[];
  nextCursor: number | null;
  total?: number;
}

export interface MeUser {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  status: UserStatus;
  emailVerified: boolean;
  phone: string | null;
  phoneVerified: boolean;
  /** True when the platform currently requires a verified mobile number (an Admin setting). */
  phoneRequired: boolean;
  mfaEnabled: boolean;
  permissions: string[];
  marketingConsent: boolean;
  business: { id: string; name: string; status: BusinessStatus; logoUrl: string | null; onboardingComplete: boolean; legalStatus: LegalStatus } | null;
  creator: {
    id: string;
    displayName: string;
    status: CreatorStatus;
    permitStatus: PermitStatus;
    avatarUrl: string | null;
    payoutStatus: PayoutAccountStatus;
    identityStatus: LegalStatus;
  } | null;
}

/** One signed-in device. `id` is the session family; nothing here can be used to sign in. */
export interface SessionDTO {
  id: string;
  /** Short device description taken from the user agent, e.g. "iPhone app". */
  device: string;
  signedInAt: string;
  lastActiveAt: string;
  current: boolean;
}

export interface AuthSession {
  accessToken: string;
  refreshToken: string;
  accessTokenExpiresAt: string;
  user: MeUser;
}

export type PayoutAccountStatus = 'not_started' | 'not_available' | 'pending' | 'enabled' | 'restricted';

export interface Category {
  slug: string;
  name: string;
}

export interface CreatorCard {
  id: string;
  displayName: string;
  avatarUrl: string | null;
  initials: string;
  emirate: string;
  city: string;
  primaryCategory: Category | null;
  categories: Category[];
  platforms: Platform[];
  followers: number | null;
  avgViews: number | null;
  engagementBps: number | null;
  uaeAudienceBps: number | null;
  metricsSource: MetricSource | null;
  startingPrice: number | null;
  profileVerified: boolean;
  permitVerified: boolean;
  availableForWork: boolean;
  /** Who the creator says mostly follows them. Creator-submitted, never verified. */
  audienceGroups: AudienceGroup[];
  isDemo: boolean;
  saved: boolean;
}

export interface SocialAccountDTO {
  id: string;
  platform: Platform;
  handle: string;
  profileUrl: string;
  followers: number;
  avgViews: number | null;
  avgLikes: number | null;
  avgComments: number | null;
  engagementBps: number | null;
  uaeAudienceBps: number | null;
  source: MetricSource;
  updatedAt: string;
  hasEvidence: boolean;
}

export interface PortfolioItemDTO {
  id: string;
  url: string | null;
  format: 'image' | 'video';
  platform: Platform | null;
  caption: string | null;
  publicPostUrl: string | null;
  position: number;
}

export interface PackageDTO {
  id: string;
  title: string;
  platform: Platform;
  deliverableType: DeliverableType;
  quantity: number;
  maxDurationSeconds: number | null;
  deliveryMode: DeliveryMode;
  price: number;
  deliveryDays: number;
  revisionsIncluded: number;
  usageRights: string;
  usageRightsDays: number | null;
  description: string | null;
  addons: { id: string; title: string; price: number }[];
  archived: boolean;
}

export interface CreatorProfileDTO extends CreatorCard {
  bio: string | null;
  languages: string[];
  socialAccounts: SocialAccountDTO[];
  portfolio: PortfolioItemDTO[];
  packages: PackageDTO[];
  rating: { average: number | null; count: number };
  reviews: { id: string; stars: number; comment: string | null; businessName: string; createdAt: string }[];
  permit: { status: 'verified'; expiresOn: string | null } | null;
}

/** The creator's own editable view (includes private fields; never served to businesses). */
export interface MyCreatorProfileDTO extends CreatorProfileDTO {
  status: CreatorStatus;
  legalName: string | null;
  reviewNote: string | null;
  permitSubmission: {
    status: PermitStatus;
    permitNumber: string | null;
    issuingAuthority: string | null;
    expiresOn: string | null;
    reviewNote: string | null;
  } | null;
  payoutStatus: PayoutAccountStatus;
}

export interface BusinessProfileDTO {
  id: string;
  businessName: string;
  businessType: string;
  category: Category | null;
  description: string | null;
  websiteUrl: string | null;
  instagramHandle: string | null;
  tiktokHandle: string | null;
  emirate: string;
  city: string;
  area: string | null;
  businessEmail: string | null;
  businessPhone: string | null;
  logoUrl: string | null;
  status: BusinessStatus;
  verified: boolean;
  preferences: {
    marketingGoal: string | null;
    preferredCategories: string[];
    budgetMin: number | null;
    budgetMax: number | null;
    preferredPlatforms: Platform[];
    preferredEmirates: string[];
    targetMarket: TargetMarket | null;
  } | null;
  isDemo: boolean;
}

export interface Counterpart {
  id: string;
  name: string;
  avatarUrl: string | null;
  initials: string;
  verified: boolean;
}

export interface OfferVersionDTO {
  id: string;
  version: number;
  senderRole: 'business' | 'creator';
  status: OfferVersionStatus;
  terms: OfferTerms;
  message: string | null;
  expiresAt: string;
  createdAt: string;
  /** Role-appropriate quote: what the viewer would pay / receive for this version. */
  quote: FeeQuote;
}

export interface DealSummaryDTO {
  id: string;
  reference: string;
  status: DealStatus;
  statusLabel: string;
  nextStep: string;
  needsMyAction: boolean;
  counterpart: Counterpart;
  deliverableSummary: string;
  price: number;
  deliveryMode: DeliveryMode;
  deadlineAt: string | null;
  updatedAt: string;
  pendingOnRole: 'business' | 'creator' | null;
  isDemo: boolean;
  /** Admin views only: the business side (counterpart is the creator). */
  business?: Counterpart;
}

export interface ContentSubmissionDTO {
  id: string;
  version: number;
  caption: string | null;
  platform: Platform;
  note: string | null;
  durationSeconds: number | null;
  status: 'submitted' | 'platform_flagged' | 'in_review' | 'changes_requested' | 'approved' | 'superseded' | 'auto_declined';
  /** Report from the automatic rule checks run when this version was submitted. */
  automatedCheck: AutomatedCheckReport | null;
  /** Optional AI notes for the reviewer (business/admin only). Advisory; never a decision. */
  aiAdvisory: {
    status: 'not_requested' | 'pending' | 'done' | 'failed' | 'not_configured';
    summary: string | null;
    notes: { topic: string; note: string }[];
  } | null;
  files: { id: string; url: string | null; mimeType: string; fileName: string; sizeBytes: number }[];
  createdAt: string;
  reviews: {
    id: string;
    reviewerRole: 'business' | 'admin';
    decision: string;
    checklist: Record<string, boolean>;
    failedItems: string[];
    comment: string | null;
    timestampSeconds: number | null;
    createdAt: string;
  }[];
}

export interface PostLinkDTO {
  id: string;
  url: string;
  platform: Platform;
  status: 'submitted' | 'confirmed' | 'flagged';
  /** Automatic link check. Not proof the post is live unless verification is 'verified'. */
  linkCheck: PostLinkCheck | null;
  evidence: { id: string; url: string | null }[];
  comment: string | null;
  postedAt: string | null;
  createdAt: string;
}

export interface MetricsSnapshotDTO {
  id: string;
  views: number | null;
  likes: number | null;
  comments: number | null;
  saves: number | null;
  shares: number | null;
  promoCodeUses: number | null;
  linkClicks: number | null;
  source: MetricSource;
  capturedAt: string;
  createdAt: string;
  hasEvidence: boolean;
}

export interface PaymentDTO {
  id: string;
  status: PaymentStatus;
  providerStatus: string | null;
  provider: string;
  amount: number;
  currency: string;
  createdAt: string;
  updatedAt: string;
  refundedAmount: number;
}

export interface PayoutDTO {
  id: string;
  status: 'pending' | 'processing' | 'paid' | 'failed' | 'cancelled';
  amount: number;
  currency: string;
  providerReferenceMasked: string | null;
  failureReason: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DisputeDTO {
  id: string;
  status: 'open' | 'under_review' | 'resolved';
  reason: DisputeReason;
  description: string;
  openedByRole: 'business' | 'creator';
  outcome: DisputeOutcome | null;
  resolution: string | null;
  createdAt: string;
  resolvedAt: string | null;
}

export interface ActivityEventDTO {
  id: string;
  type: string;
  actorRole: string;
  description: string;
  fromStatus: DealStatus | null;
  toStatus: DealStatus | null;
  createdAt: string;
}

export interface DealDetailDTO extends DealSummaryDTO {
  viewerRole: 'business' | 'creator' | 'admin';
  statusExplanation: string;
  business: Counterpart;
  creator: Counterpart;
  activeOffer: OfferVersionDTO | null;
  agreedTerms: OfferTerms | null;
  offerVersions: OfferVersionDTO[];
  quote: FeeQuote | null;
  timeline: { key: string; label: string; state: 'done' | 'current' | 'upcoming' }[];
  checklist: ChecklistItem[];
  revisionsIncluded: number;
  revisionsUsed: number;
  submissions: ContentSubmissionDTO[];
  postLinks: PostLinkDTO[];
  metrics: MetricsSnapshotDTO[];
  payment: PaymentDTO | null;
  payout: PayoutDTO | null;
  dispute: DisputeDTO | null;
  availableActions: DealAction[];
  conversationId: string;
  myRating: { stars: number; comment: string | null } | null;
  canRate: boolean;
  fundedAt: string | null;
  /** When the creator can cash out (payout_pending only). */
  payoutAvailableAt: string | null;
  /** Server-computed: payout_pending, hold over, creator cash-out enabled. */
  canCashOut: boolean;
}

export interface MessageDTO {
  id: string;
  conversationId: string;
  kind: 'text' | 'offer' | 'system';
  senderRole: 'business' | 'creator' | 'system' | 'admin';
  senderName: string | null;
  isMine: boolean;
  body: string;
  offerVersionId: string | null;
  attachments: { id: string; url: string | null; fileName: string; mimeType: string }[];
  createdAt: string;
}

export interface ConversationDTO {
  id: string;
  dealId: string | null;
  counterpart: Counterpart;
  lastMessage: { body: string; createdAt: string } | null;
  unreadCount: number;
}

export interface CheckoutQuoteDTO {
  dealId: string;
  payable: boolean;
  reason: string | null;
  quote: FeeQuote;
  explanation: string;
  paymentMode: 'sandbox' | 'live' | 'unavailable';
  supportedMethods: ('card' | 'apple_pay' | 'google_pay')[];
  existingPayment: PaymentDTO | null;
  legal: { termsUrl: string; refundPolicyUrl: string; privacyUrl: string };
  releaseExplanation: string;
}

export interface CheckoutSessionDTO {
  paymentId: string;
  checkoutUrl: string;
  returnUrlScheme: string;
  status: PaymentStatus;
  mode: 'sandbox' | 'live';
}

export interface CampaignDTO {
  id: string;
  business: Counterpart;
  title: string;
  goal: string;
  description: string;
  category: Category | null;
  platforms: Platform[];
  deliverableType: DeliverableType;
  quantity: number;
  deliveryMode: DeliveryMode;
  compensationType: 'paid' | 'product_exchange' | 'mixed';
  budgetMin: number | null;
  budgetMax: number | null;
  emirate: string | null;
  locationDetails: string | null;
  usageRights: string;
  applicationDeadline: string;
  contentDeadlineDays: number;
  minFollowers: number | null;
  requiresPermit: boolean;
  status: 'draft' | 'published' | 'closed';
  applicationCount?: number;
  myApplication?: { id: string; status: ApplicationStatus } | null;
  isDemo: boolean;
  createdAt: string;
}

export type ApplicationStatus = 'submitted' | 'shortlisted' | 'accepted' | 'rejected' | 'withdrawn';

export interface ApplicationDTO {
  id: string;
  campaignId: string;
  campaignTitle: string;
  creator: Counterpart;
  pitch: string;
  proposedPrice: number;
  availability: string | null;
  status: ApplicationStatus;
  dealId: string | null;
  createdAt: string;
}

export interface EarningsDTO {
  /** Paid by the business, work not approved yet. The four amounts never overlap. */
  pendingAmount: number;
  /** Approved, still in the cash-out hold. */
  onHoldAmount: number;
  /** Hold ended: the creator can cash out now. */
  availableAmount: number;
  /** Whether creators start payouts themselves (platform setting). */
  creatorCashOutEnabled: boolean;
  processingAmount: number;
  paidAmount: number;
  payoutAccountStatus: PayoutAccountStatus;
  walletSupported: boolean;
  transactions: {
    dealId: string;
    dealReference: string;
    businessName: string;
    grossAmount: number;
    platformFee: number;
    otherDeductions: number;
    netPayout: number;
    status: 'awaiting_payment' | 'in_progress' | 'payout_pending' | 'payout_processing' | 'paid' | 'failed' | 'on_hold';
    date: string;
    providerReferenceMasked: string | null;
    /** payout_pending only: when cash out becomes available. */
    availableAt: string | null;
    canCashOut: boolean;
  }[];
}

export interface StatsPost {
  dealId: string;
  reference: string;
  title: string;
  platform: Platform | null;
  postUrl: string | null;
  views: number;
  likes: number;
  comments: number;
  saves: number;
  shares: number;
  promoCodeUses: number;
  linkClicks: number;
  /** What the business paid (business view) or the creator received or will receive (creator view). */
  amount: number;
  source: MetricSource;
  capturedAt: string;
}

export interface StatsPerformer {
  id: string;
  name: string;
  avatarUrl: string | null;
  initials: string;
  isDemo: boolean;
  posts: number;
  views: number;
  likes: number;
  comments: number;
  saves: number;
  /** (likes + comments + saves) / views, in basis points. Null when there are no views. */
  engagementBps: number | null;
  amount: number;
  /** Amount per 1,000 views in fils. Null when there are no views. */
  costPerThousandViews: number | null;
  items: StatsPost[];
}

export interface StatsDTO {
  range: { from: string; to: string };
  totals: {
    completedDeals: number;
    activeDeals: number;
    waitingForReview: number;
    views: number;
    likes: number;
    comments: number;
    saves: number;
    promoCodeUses: number;
    linkClicks: number;
    spendOrEarnings: number;
  };
  viewsByDay: { date: string; views: number }[];
  byCounterpart: { id: string; name: string; views: number; deals: number }[];
  /** One row per influencer (for a business) or per business (for a creator) with posted results. */
  performers: StatsPerformer[];
  provenance: Record<MetricSource, number>;
  needsAttention: { dealId: string; reference: string; label: string }[];
  recentActivity: { dealId: string; reference: string; description: string; createdAt: string }[];
}

export interface NotificationDTO {
  id: string;
  type: NotificationType;
  title: string;
  body: string;
  dealId: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface HelpArticleDTO {
  id: string;
  slug: string;
  category: string;
  title: string;
  body: string;
  updatedAt: string;
}

export interface SupportTicketDTO {
  id: string;
  reference: string;
  subject: string;
  category: string;
  status: 'open' | 'pending_user' | 'escalated' | 'closed';
  dealId: string | null;
  createdAt: string;
  updatedAt: string;
  messages?: { id: string; authorRole: string; authorName: string; body: string; createdAt: string }[];
  requester?: { id: string; name: string; email: string };
  assignee?: { id: string; name: string } | null;
}

export interface UploadTicketDTO {
  uploadId: string;
  uploadUrl: string;
  method: 'PUT';
  headers: Record<string, string>;
  expiresAt: string;
}

export interface UploadDTO {
  id: string;
  purpose: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  status: 'pending' | 'uploaded' | 'rejected';
  url: string | null;
}

export interface PublicConfigDTO {
  brand: { name: string; supportEmail: string; primaryColor: string; accentColor: string; social: SocialLinksDTO };
  paymentMode: 'sandbox' | 'live' | 'unavailable';
  feeMode: string;
  commissionBps: number;
  categories: Category[];
  emirates: string[];
  legal: { termsUrl: string; privacyUrl: string; refundPolicyUrl: string };
  promotion: { business: PromotionBanner | null; creator: PromotionBanner | null };
  featureFlags: Record<string, boolean>;
}

export interface PromotionBanner {
  id: string;
  name: string;
  headline: string;
  detail: string;
  endsAt: string;
  remainingSlots: number;
}

/** Promotion status for the *current* account (drives "No commission on eligible first deals"). */
export interface MyPromotionDTO {
  eligible: boolean;
  enrolled: boolean;
  promotion: PromotionBanner | null;
  dealsRemaining: number;
}

// -------- Admin --------
export interface AdminOverviewDTO {
  newUsers7d: number;
  pendingCreatorReviews: number;
  pendingBusinessReviews: number;
  pendingPermitReviews: number;
  activeDeals: number;
  contentAwaitingReview: number;
  openDisputes: number;
  paymentsNeedingAttention: number;
  completedDeals: number;
  grossDealValue: number;
  platformRevenue: number;
  paymentMode: 'sandbox' | 'live' | 'unavailable';
  dealsByStatus: { status: DealStatus; count: number }[];
}

export interface AdminUserRow {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  status: UserStatus;
  profileId: string | null;
  profileName: string | null;
  profileStatus: string | null;
  handle: string | null;
  isDemo: boolean;
  createdAt: string;
}

export interface AdminPaymentRow {
  id: string;
  dealId: string;
  dealReference: string;
  provider: string;
  providerReference: string | null;
  amount: number;
  fee: number;
  currency: string;
  status: PaymentStatus;
  providerStatus: string | null;
  webhookStatus: 'none' | 'processed' | 'failed' | 'pending';
  refundedAmount: number;
  payoutStatus: string | null;
  createdAt: string;
}

export interface AuditLogRow {
  id: string;
  actorId: string | null;
  actorEmail: string | null;
  actorRole: string;
  action: string;
  subjectType: string;
  subjectId: string | null;
  metadata: Record<string, unknown>;
  ip: string | null;
  createdAt: string;
}

export type { DealListGroup };

// ---------- Legal details ----------
export type LegalStatus = 'not_submitted' | 'pending' | 'verified' | 'rejected';
export type LegalDocumentKind = 'trade_licence' | 'signatory_id' | 'vat_certificate' | 'identity' | 'freelance_licence';

export interface LegalRequirement {
  key: string;
  label: string;
  /** Why we ask, in one plain sentence. */
  why: string;
  required: boolean;
  done: boolean;
}

export interface UaePassLinkDTO {
  /** False until the platform is onboarded with UAE PASS and configured on the server. */
  available: boolean;
  environment: 'staging' | 'production' | null;
  linked: boolean;
  /** SOP1 = unverified account; SOP2 / SOP3 = Emirates ID verified. */
  level: 'SOP1' | 'SOP2' | 'SOP3' | null;
  verified: boolean;
}

export interface LegalProfileDTO {
  role: 'business' | 'creator';
  status: LegalStatus;
  reviewNote: string | null;
  submittedAt: string | null;
  /** What the missing verification currently blocks, in plain words. Empty when nothing is blocked. */
  blocks: string[];
  requirements: LegalRequirement[];
  documents: { kind: LegalDocumentKind; status: 'pending' | 'accepted' | 'rejected'; uploadedAt: string }[];
  uaePass: UaePassLinkDTO;
  /** The hosted ID check can be started (creators only). */
  idCheckAvailable: boolean;
  business: {
    legalName: string | null;
    tradeLicenceNumber: string | null;
    licenceAuthority: string | null;
    licenceExpiresOn: string | null;
    licenceExpired: boolean;
    signatoryName: string | null;
    signatoryRole: string | null;
    trn: string | null;
  } | null;
  creator: {
    legalName: string | null;
    dateOfBirth: string | null;
    residency: 'resident' | 'visitor' | null;
    idType: 'emirates_id' | 'passport' | 'uae_pass' | null;
    licenceNumber: string | null;
    licenceAuthority: string | null;
    licenceExpiresOn: string | null;
    trn: string | null;
    permitStatus: string;
  } | null;
}

// ---------- Match assistant ----------
export interface MatchedCreator {
  creator: CreatorCard;
  /** 0 to 100: how well this creator fits the brief. Not a prediction of results. */
  score: number;
  reasons: string[];
  cautions: string[];
  suggestedPackage: { id: string; title: string; platform: Platform; price: number } | null;
}

export interface MatchCreatorsDTO {
  requestId: string;
  /** "rules": the brief was read with word lists. "ai_assisted": an AI model helped read the brief. Ranking always follows the published rules. */
  method: 'rules' | 'ai_assisted';
  understood: {
    categories: Category[];
    keywords: string[];
    targetMarket: TargetMarket;
    platform: Platform | null;
    budgetPerCreator: number | null;
    creators: number;
  };
  matches: MatchedCreator[];
  /**
   * The best-fitting creators that can be booked together inside the total budget, using each
   * one's suggested package. Null when no budget was given or nobody fits it.
   */
  plan: { picks: { creatorId: string; packageId: string; price: number }[]; total: number; budget: number; wanted: number } | null;
  /** How many active creators were considered. */
  considered: number;
}

export interface MatchRequestSummary {
  id: string;
  brief: string;
  budget: number | null;
  creators: number;
  targetMarket: TargetMarket;
  platform: Platform | null;
  createdAt: string;
}

export interface RecommendedBusiness {
  id: string;
  businessName: string;
  logoUrl: string | null;
  initials: string;
  category: Category | null;
  emirate: string;
  city: string;
  description: string | null;
  targetMarket: TargetMarket | null;
  verified: boolean;
  isDemo: boolean;
  score: number;
  reasons: string[];
  interested: boolean;
}

// ---------- Help assistant ----------
export interface AssistantMessageDTO {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  /** "help_articles": taken from our help articles. "ai": written by an AI model from those articles and the person's account. */
  method: 'help_articles' | 'ai' | null;
  sources: { slug: string; title: string }[];
  /** The assistant suggests contacting the support team. */
  needsHuman: boolean;
  createdAt: string;
}

export interface AssistantConversationDTO {
  messages: AssistantMessageDTO[];
  /** Whether an AI model writes the answers right now. */
  aiAnswers: boolean;
  suggestions: string[];
}

/** Our own pages. A link is empty until the owner sets it; the apps show only the ones that are set. */
export interface SocialLinksDTO { website: string; instagram: string; tiktok: string; whatsapp: string; x: string }

export interface LegalDocumentsDTO {
  version: string;
  /** False until the owner confirms a UAE lawyer reviewed the texts. The apps show a draft notice. */
  reviewedByLawyer: boolean;
  documents: import('./legal-docs').LegalDocument[];
}

export interface PhoneVerifyStatusDTO { sent: boolean; channel: 'sms' | 'whatsapp'; cooldownSeconds: number; phone: string }
