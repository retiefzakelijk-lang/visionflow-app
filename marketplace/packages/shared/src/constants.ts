/**
 * Domain constants shared by the API, admin console and mobile app.
 * Anything that is a business decision (fees, promotions, review windows)
 * lives in platform_settings in the database, NOT here.
 */

export const CURRENCY = 'AED' as const;
export const CURRENCY_MINOR_UNITS = 2;

export const USER_ROLES = ['business', 'creator', 'admin', 'support'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const USER_STATUSES = ['active', 'restricted', 'suspended', 'deleted'] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

export const BUSINESS_STATUSES = [
  'incomplete',
  'pending_review',
  'active',
  'restricted',
  'suspended',
] as const;
export type BusinessStatus = (typeof BUSINESS_STATUSES)[number];

export const CREATOR_STATUSES = [
  'draft',
  'pending_review',
  'active',
  'needs_changes',
  'restricted',
  'suspended',
] as const;
export type CreatorStatus = (typeof CREATOR_STATUSES)[number];

export const PERMIT_STATUSES = [
  'not_submitted',
  'pending',
  'verified',
  'rejected',
  'expired',
  'needs_information',
] as const;
export type PermitStatus = (typeof PERMIT_STATUSES)[number];

export const PLATFORMS = ['instagram', 'tiktok', 'youtube'] as const;
export type Platform = (typeof PLATFORMS)[number];

export const PLATFORM_LABELS: Record<Platform, string> = {
  instagram: 'Instagram',
  tiktok: 'TikTok',
  youtube: 'YouTube',
};

export const METRIC_SOURCES = ['platform_api', 'creator_submitted', 'admin_verified'] as const;
export type MetricSource = (typeof METRIC_SOURCES)[number];

export const METRIC_SOURCE_LABELS: Record<MetricSource, string> = {
  platform_api: 'Platform API',
  creator_submitted: 'Creator provided',
  admin_verified: 'Verified by our team',
};

export const DELIVERABLE_TYPES = [
  'reel',
  'tiktok_video',
  'story_set',
  'youtube_integration',
  'youtube_short',
  'ugc_video',
  'photo_set',
  'feed_post',
] as const;
export type DeliverableType = (typeof DELIVERABLE_TYPES)[number];

export const DELIVERABLE_LABELS: Record<DeliverableType, string> = {
  reel: 'Instagram Reel',
  tiktok_video: 'TikTok video',
  story_set: 'Story set',
  youtube_integration: 'YouTube integration',
  youtube_short: 'YouTube Short',
  ugc_video: 'UGC video',
  photo_set: 'Photo set',
  feed_post: 'Feed post',
};

/** posted = published on creator's channel; ugc_only = asset delivered to the business only. */
export const DELIVERY_MODES = ['posted', 'ugc_only'] as const;
export type DeliveryMode = (typeof DELIVERY_MODES)[number];

export const UAE_EMIRATES = [
  'Dubai',
  'Abu Dhabi',
  'Sharjah',
  'Ajman',
  'Ras Al Khaimah',
  'Fujairah',
  'Umm Al Quwain',
] as const;
export type Emirate = (typeof UAE_EMIRATES)[number];

export const MARKETING_GOALS = [
  'awareness',
  'content_creation',
  'visits',
  'sales',
  'launch_event',
  'other',
] as const;
export type MarketingGoal = (typeof MARKETING_GOALS)[number];

export const PAYMENT_STATUSES = [
  'not_started',
  'checkout_created',
  'requires_action',
  'processing',
  'succeeded',
  'failed',
  'cancelled',
  'partially_refunded',
  'refunded',
  'disputed',
  'payout_pending',
  'payout_processing',
  'payout_paid',
  'payout_failed',
  'on_hold',
] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const DISPUTE_REASONS = [
  'content_not_delivered',
  'content_not_as_agreed',
  'post_not_published',
  'late_delivery',
  'payment_issue',
  'communication',
  'other',
] as const;
export type DisputeReason = (typeof DISPUTE_REASONS)[number];

export const DISPUTE_OUTCOMES = [
  'creator_completes_work',
  'business_accepts_content',
  'revision_agreed',
  'partial_refund',
  'full_refund',
  'payout_to_creator',
  'escalated',
] as const;
export type DisputeOutcome = (typeof DISPUTE_OUTCOMES)[number];

export const ADMIN_PERMISSIONS = [
  'users.review',
  'users.suspend',
  'permits.review',
  'content.review',
  'disputes.manage',
  'finance.view',
  'finance.refund',
  'finance.payout',
  'settings.manage',
  'support.manage',
  'audit.view',
] as const;
export type AdminPermission = (typeof ADMIN_PERMISSIONS)[number];

export const NOTIFICATION_TYPES = [
  'offer_new',
  'offer_countered',
  'offer_accepted',
  'offer_declined',
  'payment_confirmed',
  'work_started',
  'content_submitted',
  'revision_requested',
  'content_approved',
  'content_declined',
  'cash_out_available',
  'post_submitted',
  'post_confirmed',
  'payout_initiated',
  'payout_completed',
  'deadline_reminder',
  'dispute_opened',
  'dispute_resolved',
  'support_reply',
  'profile_reviewed',
  'legal_reviewed',
  'creator_interested',
  'application_received',
  'message_new',
  'perfect_match',
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

/** Upload constraints (enforced server side; mirrored client side for UX only). */
export const UPLOAD_LIMITS = {
  image: { maxBytes: 15 * 1024 * 1024, mime: ['image/jpeg', 'image/png', 'image/webp', 'image/heic'] },
  video: { maxBytes: 500 * 1024 * 1024, mime: ['video/mp4', 'video/quicktime', 'video/webm'] },
  document: { maxBytes: 20 * 1024 * 1024, mime: ['application/pdf', 'image/jpeg', 'image/png'] },
} as const;

export const UPLOAD_PURPOSES = [
  'avatar',
  'logo',
  'portfolio',
  'permit_document',
  'verification_document',
  'brand_asset',
  'content',
  'post_evidence',
  'metrics_evidence',
  'dispute_evidence',
  'message_attachment',
] as const;
export type UploadPurpose = (typeof UPLOAD_PURPOSES)[number];

/** Purposes whose files are never served publicly, even with a profile being public. */
export const PRIVATE_UPLOAD_PURPOSES: readonly UploadPurpose[] = [
  'permit_document',
  'verification_document',
  'content',
  'post_evidence',
  'metrics_evidence',
  'dispute_evidence',
  'message_attachment',
  'brand_asset',
];
