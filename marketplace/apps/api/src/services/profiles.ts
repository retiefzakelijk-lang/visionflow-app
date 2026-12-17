import {
  engagementBps,
  type AudienceGroup,
  type TargetMarket,
  type BusinessProfileDTO,
  type Category,
  type CreatorCard,
  type CreatorProfileDTO,
  type CreatorSearchInput,
  type MeUser,
  type MetricSource,
  type MyCreatorProfileDTO,
  type PackageDTO,
  type PermitStatus,
  type Platform,
} from '@cm/shared';
import type { AppContext, AuthUser } from '../context';
import type { Sql } from '../db';
import { notFound } from '../lib/errors';
import { initials, iso } from '../lib/format';
import { payoutAccountStatus } from './payments';
import { getSetting } from './settings';
import { fileUrl } from './uploads';

interface CreatorRow {
  id: string;
  user_id: string;
  display_name: string;
  legal_name: string | null;
  bio: string | null;
  avatar_upload_id: string | null;
  emirate: string;
  city: string;
  languages: string[];
  audience_groups: AudienceGroup[];
  available_for_work: boolean;
  profile_status: string;
  permit_status: string;
  profile_verified_at: Date | null;
  review_note: string | null;
  search_followers: number | null;
  search_avg_views: number | null;
  search_engagement_bps: number | null;
  search_uae_audience_bps: number | null;
  search_starting_price: number | null;
  search_metrics_source: MetricSource | null;
  is_demo: boolean;
}

/** Recomputes the denormalised discovery fields from the latest metrics snapshots and packages. */
export async function refreshCreatorSearch(sql: Sql, creatorId: string) {
  await sql.exec(
    `WITH latest AS (
       SELECT DISTINCT ON (sa.id) sa.id, m.followers, m.avg_views, m.engagement_bps, m.uae_audience_bps, m.source
         FROM social_accounts sa JOIN social_metrics_snapshots m ON m.social_account_id = sa.id
        WHERE sa.creator_id = $1 ORDER BY sa.id, m.created_at DESC
     )
     UPDATE creator_profiles SET
       search_followers = (SELECT SUM(followers) FROM latest),
       search_avg_views = (SELECT MAX(avg_views) FROM latest),
       search_engagement_bps = (SELECT MAX(engagement_bps) FROM latest),
       search_uae_audience_bps = (SELECT MAX(uae_audience_bps) FROM latest),
       search_metrics_source = (SELECT CASE WHEN bool_and(source IN ('admin_verified','platform_api')) THEN 'admin_verified' ELSE 'creator_submitted' END FROM latest),
       search_starting_price = (SELECT MIN(price) FROM creator_packages WHERE creator_id=$1 AND archived_at IS NULL)
     WHERE id = $1`,
    [creatorId],
  );
}

async function categoriesFor(sql: Sql, creatorIds: string[]) {
  const rows = await sql.many<{ creator_id: string; slug: string; name: string; is_primary: boolean }>(
    `SELECT l.creator_id, c.slug, c.name, l.is_primary FROM creator_category_links l JOIN categories c ON c.id=l.category_id
      WHERE l.creator_id = ANY($1::uuid[]) ORDER BY l.is_primary DESC, c.position`,
    [creatorIds],
  );
  const map = new Map<string, { slug: string; name: string; is_primary: boolean }[]>();
  for (const r of rows) map.set(r.creator_id, [...(map.get(r.creator_id) ?? []), r]);
  return map;
}

async function platformsFor(sql: Sql, creatorIds: string[]) {
  const rows = await sql.many<{ creator_id: string; platform: Platform }>(
    `SELECT creator_id, platform FROM social_accounts WHERE creator_id = ANY($1::uuid[]) ORDER BY platform`,
    [creatorIds],
  );
  const map = new Map<string, Platform[]>();
  for (const r of rows) map.set(r.creator_id, [...(map.get(r.creator_id) ?? []), r.platform]);
  return map;
}

async function toCards(ctx: AppContext, sql: Sql, rows: CreatorRow[], businessId: string | null): Promise<CreatorCard[]> {
  const ids = rows.map((r) => r.id);
  const [cats, plats] = await Promise.all([categoriesFor(sql, ids), platformsFor(sql, ids)]);
  const saved = businessId
    ? new Set((await sql.many<{ creator_id: string }>(`SELECT creator_id FROM saved_creators WHERE business_id=$1 AND creator_id = ANY($2::uuid[])`, [businessId, ids])).map((r) => r.creator_id))
    : new Set<string>();
  const compliance = await getSetting(sql, 'compliance');
  return rows.map((r) => {
    const c = cats.get(r.id) ?? [];
    return {
      id: r.id,
      displayName: r.display_name,
      avatarUrl: fileUrl(ctx, r.avatar_upload_id),
      initials: initials(r.display_name),
      emirate: r.emirate,
      city: r.city,
      primaryCategory: c[0] ? { slug: c[0].slug, name: c[0].name } : null,
      categories: c.map((x) => ({ slug: x.slug, name: x.name })),
      platforms: plats.get(r.id) ?? [],
      followers: r.search_followers,
      avgViews: r.search_avg_views,
      engagementBps: r.search_engagement_bps,
      uaeAudienceBps: r.search_uae_audience_bps,
      metricsSource: r.search_metrics_source,
      startingPrice: r.search_starting_price,
      // "Verified" badges only reflect a real admin decision — never demo data or self-reported values.
      profileVerified: !!r.profile_verified_at && !r.is_demo,
      permitVerified: compliance.showPermitStatusPublicly && r.permit_status === 'verified' && !r.is_demo,
      availableForWork: r.available_for_work,
      audienceGroups: r.audience_groups ?? [],
      isDemo: r.is_demo,
      saved: saved.has(r.id),
    };
  });
}

/** Cards for specific creators, keyed by id (used by the match assistant). */
export async function cardsForIds(ctx: AppContext, sql: Sql, ids: string[], businessId: string | null): Promise<Map<string, CreatorCard>> {
  if (!ids.length) return new Map();
  const rows = await sql.many<CreatorRow>(`SELECT c.* FROM creator_profiles c WHERE c.id = ANY($1::uuid[])`, [ids]);
  return new Map((await toCards(ctx, sql, rows, businessId)).map((c) => [c.id, c]));
}

export async function searchCreators(ctx: AppContext, user: AuthUser, q: CreatorSearchInput & { cursor: number; limit: number; sort: string }) {
  const sql = ctx.db.sql;
  const where: string[] = [`c.profile_status = 'active'`];
  const params: unknown[] = [];
  const p = (v: unknown) => {
    params.push(v);
    return `$${params.length}`;
  };
  if (q.q) {
    const term = p(`%${q.q.toLowerCase()}%`);
    where.push(`(lower(c.display_name) LIKE ${term} OR lower(c.city) LIKE ${term} OR lower(c.emirate) LIKE ${term} OR lower(coalesce(c.bio,'')) LIKE ${term}
      OR EXISTS (SELECT 1 FROM creator_category_links l JOIN categories cat ON cat.id=l.category_id WHERE l.creator_id=c.id AND lower(cat.name) LIKE ${term})
      OR EXISTS (SELECT 1 FROM social_accounts s WHERE s.creator_id=c.id AND lower(s.handle) LIKE ${term}))`);
  }
  if (q.category) where.push(`EXISTS (SELECT 1 FROM creator_category_links l JOIN categories cat ON cat.id=l.category_id WHERE l.creator_id=c.id AND cat.slug=${p(q.category)})`);
  if (q.platform) where.push(`EXISTS (SELECT 1 FROM social_accounts s WHERE s.creator_id=c.id AND s.platform=${p(q.platform)})`);
  if (q.emirate) where.push(`c.emirate = ${p(q.emirate)}`);
  if (q.minFollowers != null) where.push(`c.search_followers >= ${p(q.minFollowers)}`);
  if (q.maxFollowers != null) where.push(`c.search_followers <= ${p(q.maxFollowers)}`);
  if (q.minAvgViews != null) where.push(`c.search_avg_views >= ${p(q.minAvgViews)}`);
  if (q.minEngagementBps != null) where.push(`c.search_engagement_bps >= ${p(q.minEngagementBps)}`);
  if (q.minUaeAudienceBps != null) where.push(`c.search_uae_audience_bps >= ${p(q.minUaeAudienceBps)}`);
  if (q.minPrice != null) where.push(`c.search_starting_price >= ${p(q.minPrice)}`);
  if (q.maxPrice != null) where.push(`c.search_starting_price <= ${p(q.maxPrice)}`);
  if (q.deliverableType) where.push(`EXISTS (SELECT 1 FROM creator_packages k WHERE k.creator_id=c.id AND k.archived_at IS NULL AND k.deliverable_type=${p(q.deliverableType)})`);
  if (q.permitVerified) where.push(`c.permit_status='verified'`);
  if (q.availableOnly) where.push(`c.available_for_work`);
  const order = {
    recommended: `c.is_demo ASC, (c.profile_verified_at IS NOT NULL) DESC, c.search_engagement_bps DESC NULLS LAST, c.search_followers DESC NULLS LAST, c.id`,
    price_asc: `c.search_starting_price ASC NULLS LAST, c.id`,
    price_desc: `c.search_starting_price DESC NULLS LAST, c.id`,
    followers: `c.search_followers DESC NULLS LAST, c.id`,
    engagement: `c.search_engagement_bps DESC NULLS LAST, c.id`,
  }[q.sort as 'recommended'];
  const whereSql = where.join(' AND ');
  const total = await sql.one<{ n: number }>(`SELECT count(*)::int AS n FROM creator_profiles c WHERE ${whereSql}`, params);
  const rows = await sql.many<CreatorRow>(
    `SELECT c.* FROM creator_profiles c WHERE ${whereSql} ORDER BY ${order} LIMIT ${q.limit + 1} OFFSET ${q.cursor}`,
    params,
  );
  const hasMore = rows.length > q.limit;
  const items = await toCards(ctx, sql, rows.slice(0, q.limit), user.businessId);
  return { items, nextCursor: hasMore ? q.cursor + q.limit : null, total: total.n };
}

export function toPackageDTO(p: {
  id: string; title: string; platform: string; deliverable_type: string; quantity: number; max_duration_seconds: number | null; delivery_mode: string; price: number; delivery_days: number; revisions_included: number; usage_rights: string; usage_rights_days: number | null; description: string | null; archived_at: Date | null;
}, addons: { id: string; package_id: string; title: string; price: number }[]): PackageDTO {
  return {
    id: p.id,
    title: p.title,
    platform: p.platform as Platform,
    deliverableType: p.deliverable_type as PackageDTO['deliverableType'],
    quantity: p.quantity,
    maxDurationSeconds: p.max_duration_seconds,
    deliveryMode: p.delivery_mode as PackageDTO['deliveryMode'],
    price: p.price,
    deliveryDays: p.delivery_days,
    revisionsIncluded: p.revisions_included,
    usageRights: p.usage_rights,
    usageRightsDays: p.usage_rights_days,
    description: p.description,
    addons: addons.filter((a) => a.package_id === p.id).map((a) => ({ id: a.id, title: a.title, price: a.price })),
    archived: !!p.archived_at,
  };
}

export async function creatorProfile(ctx: AppContext, sql: Sql, creatorId: string, user: AuthUser, own = false): Promise<CreatorProfileDTO | MyCreatorProfileDTO> {
  const row = await sql.maybe<CreatorRow>(`SELECT * FROM creator_profiles WHERE id=$1`, [creatorId]);
  const isOwner = row?.user_id === user.id;
  const isStaff = user.role === 'admin' || user.role === 'support';
  if (!row || (row.profile_status !== 'active' && !isOwner && !isStaff)) throw notFound('Creator');
  const [card] = await toCards(ctx, sql, [row], user.businessId);
  const accounts = await sql.many<{
    id: string; platform: Platform; handle: string; profile_url: string; followers: number; avg_views: number | null; avg_likes: number | null; avg_comments: number | null; engagement_bps: number | null; uae_audience_bps: number | null; source: MetricSource; created_at: Date; evidence_upload_id: string | null;
  }>(
    `SELECT DISTINCT ON (sa.id) sa.id, sa.platform, sa.handle, sa.profile_url, m.followers, m.avg_views, m.avg_likes, m.avg_comments, m.engagement_bps, m.uae_audience_bps, m.source, m.created_at, m.evidence_upload_id
       FROM social_accounts sa JOIN social_metrics_snapshots m ON m.social_account_id = sa.id
      WHERE sa.creator_id=$1 ORDER BY sa.id, m.created_at DESC`,
    [creatorId],
  );
  const portfolio = await sql.many<{ id: string; upload_id: string; format: 'image' | 'video'; platform: Platform | null; caption: string | null; public_post_url: string | null; position: number }>(
    `SELECT * FROM creator_portfolio_items WHERE creator_id=$1 AND deleted_at IS NULL ORDER BY position, created_at`,
    [creatorId],
  );
  const packages = await sql.many<Parameters<typeof toPackageDTO>[0]>(
    `SELECT * FROM creator_packages WHERE creator_id=$1 ${own ? '' : 'AND archived_at IS NULL'} ORDER BY archived_at NULLS FIRST, price`,
    [creatorId],
  );
  const addons = await sql.many<{ id: string; package_id: string; title: string; price: number }>(
    `SELECT * FROM package_addons WHERE package_id = ANY($1::uuid[])`,
    [packages.map((p) => p.id)],
  );
  // Only reviews from completed deals are shown (spec §7.2).
  const reviews = await sql.many<{ id: string; stars: number; comment: string | null; business_name: string; created_at: Date }>(
    `SELECT r.id, r.stars, r.comment, b.business_name, r.created_at FROM deal_ratings r JOIN deals d ON d.id=r.deal_id JOIN business_profiles b ON b.id=d.business_id
      WHERE d.creator_id=$1 AND r.rater_role='business' AND d.status='completed' ORDER BY r.created_at DESC LIMIT 20`,
    [creatorId],
  );
  const agg = await sql.one<{ avg: string | null; n: number }>(
    `SELECT avg(r.stars)::numeric(3,2)::text AS avg, count(*)::int AS n FROM deal_ratings r JOIN deals d ON d.id=r.deal_id WHERE d.creator_id=$1 AND r.rater_role='business' AND d.status='completed'`,
    [creatorId],
  );
  const permit = await sql.maybe<{ status: string; permit_number: string | null; issuing_authority: string | null; expires_on: string | null; review_note: string | null }>(
    `SELECT * FROM permit_submissions WHERE creator_id=$1 AND status <> 'superseded' ORDER BY created_at DESC LIMIT 1`,
    [creatorId],
  );
  const base: CreatorProfileDTO = {
    ...card!,
    bio: row.bio,
    languages: row.languages,
    socialAccounts: accounts.map((a) => ({
      id: a.id,
      platform: a.platform,
      handle: a.handle,
      profileUrl: a.profile_url,
      followers: a.followers,
      avgViews: a.avg_views,
      avgLikes: a.avg_likes,
      avgComments: a.avg_comments,
      engagementBps: a.engagement_bps,
      uaeAudienceBps: a.uae_audience_bps,
      source: a.source,
      updatedAt: iso(a.created_at)!,
      hasEvidence: !!a.evidence_upload_id,
    })),
    portfolio: portfolio.map((p) => ({ id: p.id, url: fileUrl(ctx, p.upload_id), format: p.format, platform: p.platform, caption: p.caption, publicPostUrl: p.public_post_url, position: p.position })),
    packages: packages.map((p) => toPackageDTO(p, addons)),
    rating: { average: agg.avg ? Number(agg.avg) : null, count: agg.n },
    reviews: reviews.map((r) => ({ id: r.id, stars: r.stars, comment: r.comment, businessName: r.business_name, createdAt: iso(r.created_at)! })),
    permit: card!.permitVerified ? { status: 'verified', expiresOn: permit?.expires_on ?? null } : null,
  };
  if (!own) return base;
  return {
    ...base,
    status: row.profile_status as MyCreatorProfileDTO['status'],
    legalName: row.legal_name,
    reviewNote: row.review_note,
    permitSubmission: permit
      ? {
          status: permit.status as PermitStatus,
          permitNumber: permit.permit_number,
          issuingAuthority: permit.issuing_authority,
          expiresOn: permit.expires_on,
          reviewNote: permit.review_note,
        }
      : null,
    payoutStatus: await payoutAccountStatus(ctx, creatorId),
  } as MyCreatorProfileDTO;
}

export async function businessProfileDTO(ctx: AppContext, sql: Sql, businessId: string): Promise<BusinessProfileDTO> {
  const b = await sql.maybe<{
    id: string; business_name: string; business_type: string; description: string | null; website_url: string | null; instagram_handle: string | null; tiktok_handle: string | null; emirate: string; city: string; area: string | null; business_email: string | null; business_phone: string | null; logo_upload_id: string | null; status: string; verification_status: string; marketing_goal: string | null; target_market: TargetMarket | null; preferred_categories: string[]; budget_min: number | null; budget_max: number | null; preferred_platforms: Platform[]; preferred_emirates: string[]; cat_slug: string | null; cat_name: string | null; is_demo: boolean;
  }>(
    `SELECT b.*, c.slug AS cat_slug, c.name AS cat_name FROM business_profiles b LEFT JOIN categories c ON c.id=b.category_id WHERE b.id=$1`,
    [businessId],
  );
  if (!b) throw notFound('Business');
  return {
    id: b.id,
    businessName: b.business_name,
    businessType: b.business_type,
    category: b.cat_slug ? { slug: b.cat_slug, name: b.cat_name! } : null,
    description: b.description,
    websiteUrl: b.website_url,
    instagramHandle: b.instagram_handle,
    tiktokHandle: b.tiktok_handle,
    emirate: b.emirate,
    city: b.city,
    area: b.area,
    businessEmail: b.business_email,
    businessPhone: b.business_phone,
    logoUrl: fileUrl(ctx, b.logo_upload_id),
    status: b.status as BusinessProfileDTO['status'],
    verified: b.verification_status === 'verified' && !b.is_demo,
    preferences: b.marketing_goal
      ? {
          marketingGoal: b.marketing_goal,
          preferredCategories: b.preferred_categories,
          budgetMin: b.budget_min,
          budgetMax: b.budget_max,
          preferredPlatforms: b.preferred_platforms,
          preferredEmirates: b.preferred_emirates,
          targetMarket: b.target_market,
        }
      : null,
    isDemo: b.is_demo,
  };
}

export async function meDTO(ctx: AppContext, userId: string, sql: Sql = ctx.db.sql): Promise<MeUser> {
  const u = await sql.one<{
    id: string; email: string; full_name: string; role: MeUser['role']; status: MeUser['status']; email_verified_at: Date | null; phone: string | null; phone_verified_at: Date | null; mfa_enabled_at: Date | null; permissions: string[]; marketing_consent: boolean;
  }>(`SELECT * FROM users WHERE id=$1`, [userId]);
  const b = await sql.maybe<{ id: string; business_name: string; status: string; logo_upload_id: string | null; onboarding_completed_at: Date | null; verification_status: string; legal_submitted_at: Date | null }>(
    `SELECT id, business_name, status, logo_upload_id, onboarding_completed_at, verification_status, legal_submitted_at FROM business_profiles WHERE owner_user_id=$1`,
    [userId],
  );
  const c = await sql.maybe<{ id: string; display_name: string; profile_status: string; permit_status: string; avatar_upload_id: string | null; identity_status: string }>(
    `SELECT id, display_name, profile_status, permit_status, avatar_upload_id, identity_status FROM creator_profiles WHERE user_id=$1`,
    [userId],
  );
  return {
    id: u.id,
    email: u.email,
    fullName: u.full_name,
    role: u.role,
    status: u.status,
    emailVerified: !!u.email_verified_at,
    phone: u.phone,
    phoneVerified: !!u.phone_verified_at,
    phoneRequired: (await getSetting(ctx.db.sql, 'compliance')).requirePhoneVerification,
    mfaEnabled: !!u.mfa_enabled_at,
    permissions: u.permissions,
    marketingConsent: u.marketing_consent,
    business: b
      ? { id: b.id, name: b.business_name, status: b.status as never, logoUrl: fileUrl(ctx, b.logo_upload_id), onboardingComplete: !!b.onboarding_completed_at,
          legalStatus: (!b.legal_submitted_at ? 'not_submitted' : b.verification_status === 'verified' ? 'verified' : b.verification_status === 'rejected' ? 'rejected' : 'pending') as never }
      : null,
    creator: c
      ? { id: c.id, displayName: c.display_name, status: c.profile_status as never, permitStatus: c.permit_status as never, avatarUrl: fileUrl(ctx, c.avatar_upload_id), payoutStatus: await payoutAccountStatus(ctx, c.id), identityStatus: c.identity_status as never }
      : null,
  };
}

export async function categoryIdsForSlugs(sql: Sql, slugs: string[]): Promise<{ id: string; slug: string }[]> {
  const rows = await sql.many<{ id: string; slug: string }>(`SELECT id, slug FROM categories WHERE slug = ANY($1) AND active`, [slugs]);
  return rows;
}

export async function listCategories(sql: Sql): Promise<Category[]> {
  return sql.many<Category>(`SELECT slug, name FROM categories WHERE active ORDER BY position`);
}

export { engagementBps };
