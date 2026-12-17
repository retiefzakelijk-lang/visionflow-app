import {
  parseBrief,
  scoreBusinessForCreator,
  scoreCreator,
  type AudienceGroup,
  type MatchCandidate,
  type MatchCreatorsDTO,
  type MatchNeed,
  type MatchRequestInput,
  type MatchRequestSummary,
  type Platform,
  type RecommendedBusiness,
  type TargetMarket,
  type CreatorCard,
} from '@cm/shared';
import type { AppContext, AuthUser } from '../context';
import type { Sql } from '../db';
import { track } from '../lib/analytics';
import { conflict, notFound } from '../lib/errors';
import { initials, iso } from '../lib/format';
import { notify } from './notifications';
import { cardsForIds, listCategories } from './profiles';
import { getSetting } from './settings';
import { fileUrl } from './uploads';

const TOP = 10;
/** A creator needs at least this score to be put in a booking plan. */
const PLAN_MIN_SCORE = 40;

interface CandidateRow {
  id: string;
  bio: string | null;
  emirate: string;
  languages: string[];
  audience_groups: AudienceGroup[];
  available_for_work: boolean;
  permit_status: string;
  search_avg_views: number | null;
  search_engagement_bps: number | null;
  search_uae_audience_bps: number | null;
  search_starting_price: number | null;
  categories: string[] | null;
  platforms: Platform[] | null;
  package_text: string | null;
}

async function loadCandidates(sql: Sql) {
  const rows = await sql.many<CandidateRow>(
    `SELECT c.id, c.bio, c.emirate, c.languages, c.audience_groups, c.available_for_work, c.permit_status,
            c.search_avg_views, c.search_engagement_bps, c.search_uae_audience_bps, c.search_starting_price,
            (SELECT array_agg(cat.slug ORDER BY l.is_primary DESC, cat.slug) FROM creator_category_links l JOIN categories cat ON cat.id=l.category_id WHERE l.creator_id=c.id) AS categories,
            (SELECT array_agg(DISTINCT s.platform) FROM social_accounts s WHERE s.creator_id=c.id) AS platforms,
            (SELECT string_agg(k.title || ' ' || coalesce(k.description,''), ' ') FROM creator_packages k WHERE k.creator_id=c.id AND k.archived_at IS NULL) AS package_text
       FROM creator_profiles c WHERE c.profile_status='active'`,
  );
  const packages = await sql.many<{ id: string; creator_id: string; title: string; platform: Platform; price: number }>(
    `SELECT k.id, k.creator_id, k.title, k.platform, k.price FROM creator_packages k JOIN creator_profiles c ON c.id=k.creator_id
      WHERE c.profile_status='active' AND k.archived_at IS NULL ORDER BY k.price`,
  );
  return { rows, packages };
}

const toCandidate = (r: CandidateRow, platformPrice: number | null): MatchCandidate => ({
  categories: r.categories ?? [],
  primaryCategory: r.categories?.[0] ?? null,
  platforms: r.platforms ?? [],
  audienceGroups: r.audience_groups,
  languages: r.languages,
  emirate: r.emirate,
  text: `${r.bio ?? ''} ${r.package_text ?? ''}`,
  startingPrice: r.search_starting_price,
  platformPrice,
  engagementBps: r.search_engagement_bps,
  avgViews: r.search_avg_views,
  uaeAudienceBps: r.search_uae_audience_bps,
  availableForWork: r.available_for_work,
  permitVerified: r.permit_status === 'verified',
});

/** Reads the brief. Word lists always run; an AI model may add to them when an admin has turned that on. */
async function readBrief(ctx: AppContext, sql: Sql, input: MatchRequestInput & { creators: number }, slugs: string[]): Promise<{ need: MatchNeed; method: 'rules' | 'ai_assisted' }> {
  const perCreator = input.budget ? Math.floor(input.budget / input.creators) : null;
  const need = parseBrief(input.brief, { budget: perCreator, targetMarket: input.targetMarket ?? null, platform: input.platform ?? null, emirate: input.emirate ?? null });
  const settings = await getSetting(sql, 'matching');
  if (!settings.aiBriefReading || !ctx.briefReader.configured) return { need, method: 'rules' };
  try {
    const ai = await ctx.briefReader.read(input.brief, slugs);
    // Only accept categories from our own list; the model's output is treated as untrusted input.
    const aiCats = ai.categories.filter((c) => slugs.includes(c));
    need.categories = [...new Set([...aiCats, ...need.categories])];
    need.keywords = [...new Set([...need.keywords, ...ai.keywords.map((k) => k.toLowerCase().trim()).filter((k) => /^[\p{L}\p{N}-]{3,30}$/u.test(k))])].slice(0, 16);
    if (!input.targetMarket && need.targetMarket === 'everyone' && ai.targetMarket !== 'not_stated') need.targetMarket = ai.targetMarket;
    return { need, method: 'ai_assisted' };
  } catch (err) {
    ctx.log.warn(`AI brief reading failed; using rules only: ${(err as Error).message}`);
    return { need, method: 'rules' };
  }
}

export async function matchCreators(ctx: AppContext, user: AuthUser, input: MatchRequestInput & { creators: number }): Promise<MatchCreatorsDTO> {
  const sql = ctx.db.sql;
  const categories = await listCategories(sql);
  const { need, method } = await readBrief(ctx, sql, input, categories.map((c) => c.slug));
  const { rows, packages } = await loadCandidates(sql);
  const byCreator = new Map<string, typeof packages>();
  for (const p of packages) byCreator.set(p.creator_id, [...(byCreator.get(p.creator_id) ?? []), p]);

  const scored = rows
    .map((r) => {
      const mine = byCreator.get(r.id) ?? [];
      const onPlatform = need.platform ? mine.filter((p) => p.platform === need.platform) : mine;
      const result = scoreCreator(need, toCandidate(r, need.platform ? (onPlatform[0]?.price ?? null) : null));
      // Suggest the best package that fits the budget, or the cheapest when none does.
      const pool = onPlatform.length ? onPlatform : mine;
      const within = need.budget != null ? pool.filter((p) => p.price <= need.budget!) : pool;
      const pick = within.length ? (need.budget != null ? within[within.length - 1] : within[0]) : pool[0];
      return { row: r, result, pick: pick ?? null };
    })
    .filter((s) => s.result.score > 0)
    .sort((a, b) => b.result.score - a.result.score || (b.row.search_engagement_bps ?? 0) - (a.row.search_engagement_bps ?? 0) || a.row.id.localeCompare(b.row.id))
    .slice(0, TOP);

  const cards = await cardsForIds(ctx, sql, scored.map((s) => s.row.id), user.businessId);
  const matches = scored.flatMap((s) => {
    const creator = cards.get(s.row.id);
    if (!creator) return [];
    return [{ creator, score: s.result.score, reasons: s.result.reasons, cautions: s.result.cautions, suggestedPackage: s.pick ? { id: s.pick.id, title: s.pick.title, platform: s.pick.platform, price: s.pick.price } : null }];
  });

  // Booking plan: walk down the ranking and take each creator whose suggested package still fits
  // what is left of the total budget, until the number wanted is reached.
  let plan: MatchCreatorsDTO['plan'] = null;
  if (input.budget) {
    const picks: NonNullable<MatchCreatorsDTO['plan']>['picks'] = [];
    let total = 0;
    for (const m of matches) {
      if (picks.length >= input.creators) break;
      const pkg = m.suggestedPackage;
      if (!pkg || !m.creator.availableForWork || m.score < PLAN_MIN_SCORE || total + pkg.price > input.budget) continue;
      picks.push({ creatorId: m.creator.id, packageId: pkg.id, price: pkg.price });
      total += pkg.price;
    }
    if (picks.length) plan = { picks, total, budget: input.budget, wanted: input.creators };
  }

  const saved = await sql.one<{ id: string }>(
    `INSERT INTO match_requests (business_id, requested_by, brief, budget, creators_wanted, target_market, platform, emirate, parsed, method, results)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
    [user.businessId, user.id, input.brief, input.budget ?? null, input.creators, need.targetMarket, need.platform, need.emirate,
      JSON.stringify({ categories: need.categories, keywords: need.keywords }), method, JSON.stringify(matches.map((m) => ({ creatorId: m.creator.id, score: m.score })))],
  );
  await track(sql, ctx.cfg.ANALYTICS_HASH_SECRET, 'match_requested', user.id, { method, results: matches.length, targetMarket: need.targetMarket, hasBudget: need.budget != null });
  return {
    requestId: saved.id,
    method,
    understood: {
      categories: need.categories.flatMap((slug) => categories.filter((c) => c.slug === slug)),
      keywords: need.keywords,
      targetMarket: need.targetMarket,
      platform: need.platform,
      budgetPerCreator: need.budget,
      creators: input.creators,
    },
    matches,
    plan,
    considered: rows.length,
  };
}

/** "Recommended for you" on the creator side: businesses that fit what the creator posts. */
export async function recommendedBusinesses(ctx: AppContext, creatorId: string): Promise<RecommendedBusiness[]> {
  const sql = ctx.db.sql;
  const me = await sql.maybe<CandidateRow>(
    `SELECT c.id, c.bio, c.emirate, c.languages, c.audience_groups, c.available_for_work, c.permit_status,
            c.search_avg_views, c.search_engagement_bps, c.search_uae_audience_bps, c.search_starting_price,
            (SELECT array_agg(cat.slug ORDER BY l.is_primary DESC, cat.slug) FROM creator_category_links l JOIN categories cat ON cat.id=l.category_id WHERE l.creator_id=c.id) AS categories,
            (SELECT array_agg(DISTINCT s.platform) FROM social_accounts s WHERE s.creator_id=c.id) AS platforms, NULL AS package_text
       FROM creator_profiles c WHERE c.id=$1`,
    [creatorId],
  );
  if (!me) return [];
  const mine = toCandidate(me, null);
  const rows = await sql.many<{
    id: string; business_name: string; logo_upload_id: string | null; emirate: string; city: string; description: string | null; target_market: TargetMarket | null;
    verification_status: string; is_demo: boolean; preferred_categories: string[]; preferred_platforms: Platform[]; preferred_emirates: string[]; budget_min: number | null; budget_max: number | null;
    cat_slug: string | null; cat_name: string | null; interested: boolean;
  }>(
    `SELECT b.*, cat.slug AS cat_slug, cat.name AS cat_name,
            EXISTS (SELECT 1 FROM creator_interests i WHERE i.business_id=b.id AND i.creator_id=$1) AS interested
       FROM business_profiles b LEFT JOIN categories cat ON cat.id=b.category_id
      WHERE b.status IN ('active','pending_review') AND b.onboarding_completed_at IS NOT NULL`,
    [creatorId],
  );
  return rows
    .map((b) => {
      const r = scoreBusinessForCreator(
        { categorySlug: b.cat_slug, preferredCategories: b.preferred_categories, preferredPlatforms: b.preferred_platforms, preferredEmirates: b.preferred_emirates, targetMarket: b.target_market, budgetMin: b.budget_min, budgetMax: b.budget_max, emirate: b.emirate },
        mine,
      );
      return {
        id: b.id,
        businessName: b.business_name,
        logoUrl: fileUrl(ctx, b.logo_upload_id),
        initials: initials(b.business_name),
        category: b.cat_slug ? { slug: b.cat_slug, name: b.cat_name! } : null,
        emirate: b.emirate,
        city: b.city,
        description: b.description,
        targetMarket: b.target_market,
        verified: b.verification_status === 'verified' && !b.is_demo,
        isDemo: b.is_demo,
        score: r.score,
        reasons: r.reasons,
        interested: b.interested,
      };
    })
    .filter((b) => b.score >= 25)
    .sort((a, b) => b.score - a.score || a.businessName.localeCompare(b.businessName))
    .slice(0, TOP);
}

/** A creator tells a business they would like to work together. The business is notified once. */
export async function expressInterest(ctx: AppContext, user: AuthUser, businessId: string) {
  if (!user.creatorId) throw conflict('PROFILE_REQUIRED', 'Complete your creator profile first');
  await ctx.db.tx(async (sql) => {
    const me = await sql.one<{ display_name: string; profile_status: string }>(`SELECT display_name, profile_status FROM creator_profiles WHERE id=$1`, [user.creatorId]);
    if (me.profile_status !== 'active') throw conflict('PROFILE_NOT_ACTIVE', 'Your profile needs to be approved before you can contact businesses');
    const b = await sql.maybe<{ owner_user_id: string; business_name: string }>(`SELECT owner_user_id, business_name FROM business_profiles WHERE id=$1 AND status IN ('active','pending_review')`, [businessId]);
    if (!b) throw notFound('Business');
    const added = await sql.maybe(`INSERT INTO creator_interests (creator_id, business_id) VALUES ($1,$2) ON CONFLICT DO NOTHING RETURNING creator_id`, [user.creatorId, businessId]);
    if (added) await notify(ctx, sql, b.owner_user_id, 'creator_interested', { creator: me.display_name, business: b.business_name });
  });
  return { interested: true };
}

/** Creators who said they are interested in this business, newest first. */
export async function interestedCreators(ctx: AppContext, businessId: string): Promise<CreatorCard[]> {
  const sql = ctx.db.sql;
  const ids = (await sql.many<{ creator_id: string }>(
    `SELECT i.creator_id FROM creator_interests i JOIN creator_profiles c ON c.id=i.creator_id
      WHERE i.business_id=$1 AND c.profile_status='active' ORDER BY i.created_at DESC LIMIT 20`,
    [businessId],
  )).map((r) => r.creator_id);
  const cards = await cardsForIds(ctx, sql, ids, businessId);
  return ids.flatMap((id) => cards.get(id) ?? []);
}

/** The business's most recent briefs, so they can run one again. */
export async function recentMatchRequests(ctx: AppContext, businessId: string): Promise<MatchRequestSummary[]> {
  const rows = await ctx.db.sql.many<{ id: string; brief: string; budget: number | null; creators_wanted: number; target_market: TargetMarket; platform: Platform | null; created_at: Date }>(
    `SELECT DISTINCT ON (brief, budget, creators_wanted, target_market, platform) id, brief, budget, creators_wanted, target_market, platform, created_at
       FROM match_requests WHERE business_id=$1 ORDER BY brief, budget, creators_wanted, target_market, platform, created_at DESC`,
    [businessId],
  );
  return rows
    .sort((a, b) => b.created_at.getTime() - a.created_at.getTime())
    .slice(0, 5)
    .map((r) => ({ id: r.id, brief: r.brief, budget: r.budget == null ? null : Number(r.budget), creators: r.creators_wanted, targetMarket: r.target_market, platform: r.platform, createdAt: iso(r.created_at)! }));
}
