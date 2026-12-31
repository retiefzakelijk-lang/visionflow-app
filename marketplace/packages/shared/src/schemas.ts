/**
 * Zod schemas for every API input. The API validates with these; the mobile app and
 * admin console reuse them for inline form validation.
 */
import { z } from 'zod';
import { AUDIENCE_GROUPS, TARGET_MARKETS } from './matching';
import { isCommonPassword } from './password-blocklist';
import {
  DELIVERABLE_TYPES,
  DELIVERY_MODES,
  DISPUTE_OUTCOMES,
  DISPUTE_REASONS,
  MARKETING_GOALS,
  METRIC_SOURCES,
  PLATFORMS,
  UAE_EMIRATES,
  UPLOAD_PURPOSES,
} from './constants';
import { DEAL_LIST_GROUPS, DEAL_STATUSES, RESOLUTION_TARGETS } from './deal-state-machine';
import { FEE_MODES } from './fees';

const trimmed = (max: number) => z.string().trim().max(max);
const optionalText = (max: number) => z.string().trim().max(max).optional().nullable();
const uuid = z.string().uuid();
const minorAmount = z.number().int().positive().max(1_000_000_000);
/** Links are opened on phones and in the staff console, so only https web addresses are accepted. */
const url = z
  .string()
  .trim()
  .url()
  .max(500)
  .refine((v) => /^https:\/\//i.test(v), 'Enter a web address starting with https://');
const optionalUrl = z
  .union([z.literal(''), url])
  .optional()
  .nullable()
  .transform((v) => (v ? v : null));

// ---------- Auth ----------
export const passwordSchema = z
  .string()
  .min(15, 'Use at least 15 characters. A short sentence works well.')
  .max(128, 'Use at most 128 characters')
  .refine((v) => !isCommonPassword(v), 'That password is too common. Choose something harder to guess');

export const registerSchema = z
  .object({
    role: z.enum(['business', 'creator']),
    fullName: trimmed(120).min(2, 'Enter your full name'),
    email: z.string().trim().toLowerCase().email('Enter a valid email address').max(254),
    password: passwordSchema,
    confirmPassword: z.string(),
    phoneCountryCode: z.string().regex(/^\+\d{1,4}$/, 'Use a code like +971').default('+971'),
    // Required: we verify the number with a code by SMS or WhatsApp.
    phoneNumber: z
      .string()
      .trim()
      .min(1, 'Enter your mobile number')
      .regex(/^\d{6,14}$/, 'Enter digits only'),
    acceptTerms: z.literal(true, { message: 'You must accept the Terms of Service and Privacy Notice' }),
    acceptRules: z.literal(true, { message: 'You must accept the rules for your account type' }),
    marketingConsent: z.boolean().default(false),
  })
  .refine((v) => v.password === v.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Passwords do not match',
  });
export type RegisterInput = z.input<typeof registerSchema>;

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(1).max(128),
  totp: z
    .string()
    .regex(/^\d{6}$/)
    .optional(),
});

export const phoneChannelSchema = z.enum(['sms', 'whatsapp']);
export type PhoneChannel = z.infer<typeof phoneChannelSchema>;
export const phoneSendSchema = z.object({ channel: phoneChannelSchema.default('sms') });
export const updatePhoneSchema = z.object({
  phoneCountryCode: z.string().regex(/^\+\d{1,4}$/, 'Use a code like +971'),
  phoneNumber: z.string().trim().regex(/^\d{6,14}$/, 'Enter digits only'),
  /** Needed only when replacing a number that is already verified. */
  currentPassword: z.string().max(200).optional(),
});

export const otpVerifySchema = z.object({
  channel: z.enum(['email', 'phone']).default('email'),
  code: z.string().regex(/^\d{6}$/, 'Enter the 6-digit code'),
});

export const forgotPasswordSchema = z.object({ email: z.string().trim().toLowerCase().email() });
export const resetPasswordSchema = z
  .object({
    email: z.string().trim().toLowerCase().email(),
    code: z.string().regex(/^\d{6}$/),
    password: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((v) => v.password === v.confirmPassword, { path: ['confirmPassword'], message: 'Passwords do not match' });

/** Change password while signed in. The current password is required, so a stolen phone cannot lock the owner out. */
export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Enter your current password').max(128),
    password: passwordSchema,
    confirmPassword: z.string(),
    /** This device's refresh token, so it stays signed in while every other device is signed out. */
    refreshToken: z.string().min(20).max(200).optional(),
  })
  .refine((v) => v.password === v.confirmPassword, { path: ['confirmPassword'], message: 'Passwords do not match' })
  .refine((v) => v.password !== v.currentPassword, { path: ['password'], message: 'Choose a password you have not used on this account just now' });

/** Lists the account's signed-in devices. The token only marks which one is "this device". */
/** Ending sessions needs the password again (OWASP ASVS 7.5.2), so a stolen access token cannot lock the owner out. */
export const sessionRevokeSchema = z.object({ currentPassword: z.string().min(1, 'Enter your password').max(128) });
export const sessionRevokeOthersSchema = sessionRevokeSchema.extend({ refreshToken: z.string().min(20).max(200) });

export const sessionListSchema = z.object({ refreshToken: z.string().min(20).max(200).optional() });

export const refreshSchema = z.object({ refreshToken: z.string().min(20).max(200) });

// ---------- Business profile ----------
export const businessProfileSchema = z.object({
  businessName: trimmed(120).min(2, 'Enter your business name'),
  businessType: z.enum(['cafe_restaurant', 'retail', 'beauty_salon', 'fitness', 'hospitality', 'events', 'ecommerce', 'services', 'other']),
  categorySlug: z.string().max(60),
  description: optionalText(600),
  websiteUrl: optionalUrl,
  instagramHandle: optionalText(60),
  tiktokHandle: optionalText(60),
  countryCode: z.string().length(2).default('AE'),
  emirate: z.enum(UAE_EMIRATES),
  city: trimmed(80).min(1),
  area: optionalText(80),
  businessEmail: z.string().trim().email().max(254).optional().nullable(),
  businessPhone: optionalText(30),
  logoUploadId: uuid.optional().nullable(),
  tradeLicenceNumber: optionalText(60),
});
export type BusinessProfileInput = z.input<typeof businessProfileSchema>;

export const businessPreferencesSchema = z.object({
  marketingGoal: z.enum(MARKETING_GOALS),
  preferredCategories: z.array(z.string().max(60)).max(12).default([]),
  budgetMin: z.number().int().nonnegative().optional().nullable(),
  budgetMax: z.number().int().nonnegative().optional().nullable(),
  preferredPlatforms: z.array(z.enum(PLATFORMS)).default([]),
  preferredEmirates: z.array(z.enum(UAE_EMIRATES)).default([]),
  /** Who the business usually wants to reach. */
  targetMarket: z.enum(TARGET_MARKETS).optional().nullable(),
});

// ---------- Creator profile ----------
export const creatorProfileSchema = z.object({
  displayName: trimmed(80).min(2, 'Enter a display name'),
  legalName: optionalText(120),
  bio: optionalText(600),
  avatarUploadId: uuid.optional().nullable(),
  countryCode: z.string().length(2).default('AE'),
  emirate: z.enum(UAE_EMIRATES),
  city: trimmed(80).min(1),
  languages: z.array(z.string().max(30)).max(8).default(['English']),
  categorySlugs: z.array(z.string().max(60)).min(1, 'Choose at least one niche').max(5),
  availableForWork: z.boolean().default(true),
  /** Who mostly follows this creator. Omit to leave unchanged. */
  audienceGroups: z.array(z.enum(AUDIENCE_GROUPS)).max(3).optional(),
});
export type CreatorProfileInput = z.input<typeof creatorProfileSchema>;

export const socialAccountSchema = z.object({
  platform: z.enum(PLATFORMS),
  handle: trimmed(60).min(1).transform((h) => h.replace(/^@/, '')),
  profileUrl: url,
  followers: z.number().int().nonnegative().max(1_000_000_000),
  avgViews: z.number().int().nonnegative().max(1_000_000_000).optional().nullable(),
  avgLikes: z.number().int().nonnegative().optional().nullable(),
  avgComments: z.number().int().nonnegative().optional().nullable(),
  /** Audience country share, bps (8200 = 82%). */
  uaeAudienceBps: z.number().int().min(0).max(10000).optional().nullable(),
  evidenceUploadId: uuid.optional().nullable(),
});
export type SocialAccountInput = z.input<typeof socialAccountSchema>;

export const portfolioItemSchema = z.object({
  uploadId: uuid,
  platform: z.enum(PLATFORMS).optional().nullable(),
  format: z.enum(['image', 'video']),
  caption: optionalText(300),
  publicPostUrl: optionalUrl,
  rightsConfirmed: z.literal(true, { message: 'Confirm you own or may share this content' }),
});

export const packageSchema = z.object({
  title: trimmed(80).min(3),
  platform: z.enum(PLATFORMS),
  deliverableType: z.enum(DELIVERABLE_TYPES),
  quantity: z.number().int().min(1).max(20),
  maxDurationSeconds: z.number().int().min(5).max(3600).optional().nullable(),
  deliveryMode: z.enum(DELIVERY_MODES),
  price: minorAmount,
  deliveryDays: z.number().int().min(1).max(90),
  revisionsIncluded: z.number().int().min(0).max(5),
  usageRights: trimmed(300).min(3),
  usageRightsDays: z.number().int().min(0).max(3650).optional().nullable(),
  description: optionalText(600),
  addons: z
    .array(z.object({ title: trimmed(80).min(2), price: minorAmount }))
    .max(5)
    .default([]),
});
export type PackageInput = z.input<typeof packageSchema>;

export const permitSubmissionSchema = z.object({
  hasPermit: z.boolean(),
  permitNumber: optionalText(60),
  issuingAuthority: optionalText(120),
  expiresOn: z.string().date().optional().nullable(),
  documentUploadId: uuid.optional().nullable(),
});

// ---------- Discovery ----------
export const creatorSearchSchema = z.object({
  q: z.string().trim().max(80).optional(),
  category: z.string().max(60).optional(),
  platform: z.enum(PLATFORMS).optional(),
  emirate: z.enum(UAE_EMIRATES).optional(),
  minFollowers: z.coerce.number().int().nonnegative().optional(),
  maxFollowers: z.coerce.number().int().nonnegative().optional(),
  minAvgViews: z.coerce.number().int().nonnegative().optional(),
  minEngagementBps: z.coerce.number().int().nonnegative().optional(),
  minUaeAudienceBps: z.coerce.number().int().min(0).max(10000).optional(),
  minPrice: z.coerce.number().int().nonnegative().optional(),
  maxPrice: z.coerce.number().int().nonnegative().optional(),
  deliverableType: z.enum(DELIVERABLE_TYPES).optional(),
  permitVerified: z.coerce.boolean().optional(),
  availableOnly: z.coerce.boolean().optional(),
  sort: z.enum(['recommended', 'price_asc', 'price_desc', 'followers', 'engagement']).default('recommended'),
  cursor: z.coerce.number().int().nonnegative().default(0),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export type CreatorSearchInput = z.input<typeof creatorSearchSchema>;

// ---------- Offers ----------
export const offerTermsSchema = z.object({
  packageId: uuid.optional().nullable(),
  platform: z.enum(PLATFORMS),
  deliverableType: z.enum(DELIVERABLE_TYPES),
  quantity: z.number().int().min(1).max(20),
  maxDurationSeconds: z.number().int().min(5).max(3600).optional().nullable(),
  deliveryMode: z.enum(DELIVERY_MODES),
  deadlineDays: z.number().int().min(1).max(120),
  revisionsIncluded: z.number().int().min(0).max(5),
  brandTags: z.array(z.string().trim().max(60)).max(10).default([]),
  hashtags: z.array(z.string().trim().max(60)).max(20).default([]),
  captionRequirements: optionalText(500),
  disclosureText: optionalText(120),
  promoCode: optionalText(40),
  logoWithinSeconds: z.number().int().min(1).max(60).optional().nullable(),
  prohibitedContent: optionalText(500),
  productDetails: optionalText(1000),
  locationDetails: optionalText(500),
  usageRights: trimmed(300).min(3),
  usageRightsDays: z.number().int().min(0).max(3650).optional().nullable(),
  exclusivity: optionalText(300),
  additionalInstructions: optionalText(1500),
  brandAssetUploadIds: z.array(uuid).max(10).default([]),
  price: minorAmount,
});
export type OfferTerms = z.output<typeof offerTermsSchema>;
export type OfferTermsInput = z.input<typeof offerTermsSchema>;

export const createOfferSchema = z.object({
  creatorId: uuid,
  terms: offerTermsSchema,
  message: optionalText(1000),
  /** Save as draft instead of sending immediately. */
  asDraft: z.boolean().default(false),
});

export const counterOfferSchema = z.object({
  /** The version being countered; must still be the active one. */
  offerVersionId: uuid,
  terms: offerTermsSchema,
  message: optionalText(1000),
});

export const respondOfferSchema = z.object({ offerVersionId: uuid, reason: optionalText(500) });

// ---------- Campaigns ----------
export const campaignSchema = z.object({
  title: trimmed(100).min(4),
  goal: z.enum(MARKETING_GOALS),
  description: trimmed(2000).min(20),
  categorySlug: z.string().max(60),
  platforms: z.array(z.enum(PLATFORMS)).min(1),
  deliverableType: z.enum(DELIVERABLE_TYPES),
  quantity: z.number().int().min(1).max(20),
  deliveryMode: z.enum(DELIVERY_MODES),
  compensationType: z.enum(['paid', 'product_exchange', 'mixed']),
  budgetMin: minorAmount.optional().nullable(),
  budgetMax: minorAmount.optional().nullable(),
  emirate: z.enum(UAE_EMIRATES).optional().nullable(),
  locationDetails: optionalText(300),
  usageRights: trimmed(300).min(3),
  applicationDeadline: z.string().date(),
  contentDeadlineDays: z.number().int().min(1).max(120),
  minFollowers: z.number().int().nonnegative().optional().nullable(),
  requiresPermit: z.boolean().default(false),
});

export const campaignSearchSchema = z.object({
  q: z.string().trim().max(80).optional(),
  category: z.string().max(60).optional(),
  platform: z.enum(PLATFORMS).optional(),
  emirate: z.enum(UAE_EMIRATES).optional(),
  minBudget: z.coerce.number().int().nonnegative().optional(),
  deliverableType: z.enum(DELIVERABLE_TYPES).optional(),
  cursor: z.coerce.number().int().nonnegative().default(0),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const applicationSchema = z.object({
  pitch: trimmed(1000).min(20, 'Tell the business why you are a good fit'),
  packageId: uuid.optional().nullable(),
  proposedPrice: minorAmount,
  availability: optionalText(200),
  portfolioItemIds: z.array(uuid).max(6).default([]),
});

// ---------- Deals ----------
export const dealListSchema = z.object({
  group: z.enum(Object.keys(DEAL_LIST_GROUPS) as [keyof typeof DEAL_LIST_GROUPS, ...(keyof typeof DEAL_LIST_GROUPS)[]]).optional(),
  cursor: z.coerce.number().int().nonnegative().default(0),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const cancelDealSchema = z.object({ reason: trimmed(500).min(3) });

export const disputeSchema = z.object({
  reason: z.enum(DISPUTE_REASONS),
  description: trimmed(2000).min(20, 'Describe the problem in a few sentences'),
  evidenceUploadIds: z.array(uuid).max(10).default([]),
});

// ---------- Checkout ----------
export const checkoutSessionSchema = z.object({
  /** Client must echo the quote it displayed; server recomputes and rejects mismatches. */
  expectedTotal: minorAmount,
  agreeToTerms: z.literal(true, { message: 'Confirm you agree to the deal terms' }),
  idempotencyKey: z.string().min(8).max(100),
});

// ---------- Content ----------
export const createUploadSchema = z.object({
  purpose: z.enum(UPLOAD_PURPOSES),
  fileName: trimmed(200).min(1),
  mimeType: z.string().max(100),
  sizeBytes: z.number().int().positive(),
  dealId: uuid.optional().nullable(),
});

export const contentSubmissionSchema = z.object({
  uploadIds: z.array(uuid).min(1, 'Add at least one file').max(10),
  caption: optionalText(2200),
  platform: z.enum(PLATFORMS),
  note: optionalText(1000),
  durationSeconds: z.number().int().positive().max(7200).optional().nullable(),
});

export const reviewDecisionSchema = z.discriminatedUnion('decision', [
  z.object({
    decision: z.literal('approve'),
    submissionId: uuid,
    checklist: z.record(z.string(), z.boolean()).default({}),
    comment: optionalText(1000),
  }),
  z.object({
    decision: z.literal('request_changes'),
    submissionId: uuid,
    checklist: z.record(z.string(), z.boolean()).default({}),
    failedItems: z.array(z.string().max(60)).min(1, 'Select at least one checklist item'),
    comment: trimmed(1500).min(10, 'Explain what needs to change'),
    timestampSeconds: z.number().int().nonnegative().optional().nullable(),
  }),
]);

export const postLinkSchema = z.object({
  url,
  platform: z.enum(PLATFORMS),
  evidenceUploadIds: z.array(uuid).max(5).default([]),
  postedAt: z.string().datetime().optional().nullable(),
});

export const postConfirmSchema = z.object({
  postLinkId: uuid,
  decision: z.enum(['confirm', 'flag']),
  comment: optionalText(1000),
});

export const metricsSnapshotSchema = z.object({
  views: z.number().int().nonnegative().optional().nullable(),
  likes: z.number().int().nonnegative().optional().nullable(),
  comments: z.number().int().nonnegative().optional().nullable(),
  saves: z.number().int().nonnegative().optional().nullable(),
  shares: z.number().int().nonnegative().optional().nullable(),
  promoCodeUses: z.number().int().nonnegative().optional().nullable(),
  linkClicks: z.number().int().nonnegative().optional().nullable(),
  evidenceUploadIds: z.array(uuid).max(5).default([]),
  capturedAt: z.string().datetime().optional().nullable(),
});

export const ratingSchema = z.object({
  stars: z.number().int().min(1).max(5),
  comment: optionalText(1000),
});

// ---------- Messaging & support ----------
export const sendMessageSchema = z.object({
  body: trimmed(4000).min(1),
  attachmentUploadIds: z.array(uuid).max(5).default([]),
});

export const reportSchema = z.object({
  targetType: z.enum(['creator_profile', 'business_profile', 'message', 'campaign']),
  targetId: uuid,
  reason: trimmed(500).min(5),
});

export const supportTicketSchema = z.object({
  subject: trimmed(140).min(4),
  category: z.enum(['account', 'creator_profiles', 'offers', 'payments', 'content', 'payouts', 'disputes', 'privacy', 'other']),
  body: trimmed(4000).min(10),
  dealId: uuid.optional().nullable(),
});

export const supportReplySchema = z.object({ body: trimmed(4000).min(1) });

export const notificationPrefsSchema = z.object({
  push: z.record(z.string(), z.boolean()).default({}),
  email: z.record(z.string(), z.boolean()).default({}),
  marketing: z.boolean().default(false),
});

export const pushTokenSchema = z.object({ token: z.string().min(10).max(300), platform: z.enum(['ios', 'android', 'web']) });

// ---------- Admin ----------
export const adminReviewSchema = z.object({
  decision: z.enum(['approve', 'reject', 'request_changes']),
  reason: optionalText(1000),
});

export const adminPermitReviewSchema = z.object({
  decision: z.enum(['verify', 'reject', 'needs_information', 'expire']),
  reason: optionalText(1000),
});

export const adminUserActionSchema = z.object({
  action: z.enum(['restrict', 'suspend', 'restore']),
  reason: trimmed(1000).min(5),
});

export const adminSessionRevokeSchema = z.object({ reason: trimmed(1000).min(5) });

export const adminNoteSchema = z.object({
  subjectType: z.enum(['user', 'deal', 'dispute', 'ticket']),
  subjectId: uuid,
  body: trimmed(2000).min(2),
});

export const adminContentReviewSchema = z.object({
  submissionId: uuid,
  decision: z.enum(['pass', 'flag', 'request_clarification']),
  reason: optionalText(1000),
});

export const adminDisputeResolutionSchema = z.object({
  outcome: z.enum(DISPUTE_OUTCOMES),
  resolution: trimmed(2000).min(10),
  targetStatus: z.enum(RESOLUTION_TARGETS as unknown as [string, ...string[]]).optional(),
  refundAmount: z.number().int().positive().optional().nullable(),
  confirm: z.literal(true),
});

export const adminRefundSchema = z.object({
  amount: minorAmount,
  reason: trimmed(1000).min(5),
  confirm: z.literal(true),
});

export const adminFinancialActionSchema = z.object({
  reason: trimmed(1000).min(5),
  confirm: z.literal(true),
});

export const adminHoldSchema = z.object({
  reason: trimmed(1000).min(5),
  targetStatus: z.enum(DEAL_STATUSES).optional(),
});

export const feeSettingsSchema = z.object({
  mode: z.enum(FEE_MODES),
  commissionBps: z.number().int().min(0).max(10000),
  splitBusinessShareBps: z.number().int().min(0).max(10000),
  minCommissionBps: z.number().int().min(0).max(10000),
  maxCommissionBps: z.number().int().min(0).max(10000),
  minDealPrice: minorAmount,
  maxDealPrice: minorAmount,
  tax: z.object({ enabled: z.boolean(), rateBps: z.number().int().min(0).max(10000), label: trimmed(60) }),
});

export const reviewWorkflowSettingsSchema = z.object({
  businessReviewWindowHours: z.number().int().min(1).max(24 * 30),
  reminderHours: z.array(z.number().int().min(1)).max(5),
  autoApproveEnabled: z.literal(false, {
    message: 'Auto-approval stays disabled until payment provider and legal terms support it',
  }),
  platformPreReviewRequired: z.boolean(),
  offerExpiryHours: z.number().int().min(1).max(24 * 30),
});

export const promotionSchema = z.object({
  name: trimmed(100).min(3),
  side: z.enum(['business', 'creator']),
  maxParticipants: z.number().int().positive().max(100000),
  maxDealsPerParticipant: z.number().int().positive().max(100),
  startsAt: z.string().datetime(),
  endsAt: z.string().datetime(),
  active: z.boolean(),
});

export const metricsVerifySchema = z.object({ snapshotId: uuid, source: z.enum(METRIC_SOURCES) });

export const helpArticleSchema = z.object({
  slug: z.string().regex(/^[a-z0-9-]+$/).max(80),
  category: z.enum(['account', 'creator_profiles', 'offers', 'payments', 'content', 'payouts', 'disputes']),
  title: trimmed(140).min(4),
  body: trimmed(8000).min(20),
  published: z.boolean(),
});

// ---------- Legal details (sign-up verification) ----------
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD');
/** UAE Tax Registration Number: 15 digits. Optional: only for VAT-registered parties. */
const trn = z.string().trim().regex(/^\d{15}$/, 'A TRN has 15 digits').optional().nullable();

export const businessLegalSchema = z.object({
  legalName: trimmed(160).min(2, 'Enter the name on the trade licence'),
  tradeLicenceNumber: trimmed(60).min(3, 'Enter the trade licence number'),
  licenceAuthority: trimmed(120).min(2, 'Enter who issued the licence'),
  licenceExpiresOn: isoDate,
  signatoryName: trimmed(120).min(2, 'Enter the authorised signatory'),
  signatoryRole: optionalText(80),
  trn,
  licenceUploadId: uuid,
  signatoryIdUploadId: uuid.optional().nullable(),
  vatCertificateUploadId: uuid.optional().nullable(),
});
export type BusinessLegalInput = z.input<typeof businessLegalSchema>;

export const creatorLegalSchema = z.object({
  legalName: trimmed(120).min(2, 'Enter your name as it appears on your ID'),
  dateOfBirth: isoDate,
  residency: z.enum(['resident', 'visitor']),
  idType: z.enum(['emirates_id', 'passport', 'uae_pass']),
  /** Not needed when idType is uae_pass and a verified UAE PASS account is linked. */
  idUploadId: uuid.optional().nullable(),
  licenceNumber: optionalText(60),
  licenceAuthority: optionalText(120),
  licenceExpiresOn: isoDate.optional().nullable(),
  licenceUploadId: uuid.optional().nullable(),
  trn,
});
export type CreatorLegalInput = z.input<typeof creatorLegalSchema>;

/** Whole years between a date of birth (YYYY-MM-DD) and `now`. */
export function ageOn(dateOfBirth: string, now: Date = new Date()): number {
  const [y, m, d] = dateOfBirth.split('-').map(Number) as [number, number, number];
  let age = now.getUTCFullYear() - y;
  if (now.getUTCMonth() + 1 < m || (now.getUTCMonth() + 1 === m && now.getUTCDate() < d)) age -= 1;
  return age;
}

// ---------- Match assistant ----------
export const matchRequestSchema = z.object({
  brief: trimmed(600).min(3, 'Tell us what you are promoting'),
  /** Total budget in fils. The server divides it by `creators` to judge each creator's price. */
  budget: z.number().int().positive().max(100_000_000).optional().nullable(),
  /** How many creators the business wants to book with that budget. */
  creators: z.number().int().min(1).max(10).default(1),
  targetMarket: z.enum(TARGET_MARKETS).optional().nullable(),
  platform: z.enum(PLATFORMS).optional().nullable(),
  emirate: z.enum(UAE_EMIRATES).optional().nullable(),
});
export type MatchRequestInput = z.input<typeof matchRequestSchema>;

// ---------- Help assistant ----------
export const assistantMessageSchema = z.object({
  message: trimmed(1000).min(2, 'Type your question'),
});
