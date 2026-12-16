import type { PromotionBanner, PromotionEligibility } from '@cm/shared';
import type { Sql } from '../db';

interface PromotionRow {
  id: string;
  name: string;
  side: 'business' | 'creator';
  max_participants: number;
  max_deals_per_participant: number;
  starts_at: Date;
  ends_at: Date;
  active: boolean;
}

async function currentPromotion(sql: Sql, side: 'business' | 'creator', now = new Date()) {
  return sql.maybe<PromotionRow & { enrolled: number }>(
    `SELECT p.*, (SELECT count(*) FROM promotion_enrolments e WHERE e.promotion_id = p.id)::int AS enrolled
       FROM promotion_campaigns p
      WHERE p.side = $1 AND p.active AND p.starts_at <= $2 AND p.ends_at > $2
      ORDER BY p.starts_at DESC LIMIT 1`,
    [side, now],
  );
}

export function bannerFor(p: PromotionRow & { enrolled: number }): PromotionBanner {
  const remaining = Math.max(0, p.max_participants - p.enrolled);
  return {
    id: p.id,
    name: p.name,
    headline: p.side === 'business' ? `Free for our first ${p.max_participants} businesses` : `Free for our first ${p.max_participants} creators`,
    detail:
      p.max_deals_per_participant === 1
        ? `No platform fee on your first eligible deal. Offer ends ${p.ends_at.toISOString().slice(0, 10)}.`
        : `No platform fee on your first ${p.max_deals_per_participant} eligible deals. Offer ends ${p.ends_at.toISOString().slice(0, 10)}.`,
    endsAt: p.ends_at.toISOString(),
    remainingSlots: remaining,
  };
}

export async function publicBanner(sql: Sql, side: 'business' | 'creator') {
  const p = await currentPromotion(sql, side);
  if (!p) return null;
  const b = bannerFor(p);
  return b.remainingSlots > 0 ? b : null;
}

/**
 * Enrols the participant (business profile id or creator profile id) if the promotion is
 * running and has free slots. Serialised with an advisory lock so the counter cannot overshoot.
 */
export async function enrolIfEligible(sql: Sql, side: 'business' | 'creator', participantId: string, now = new Date()) {
  const p = await currentPromotion(sql, side, now);
  if (!p) return false;
  await sql.exec(`SELECT pg_advisory_xact_lock(hashtext($1))`, [`promo:${p.id}`]);
  const count = await sql.one<{ n: number }>(`SELECT count(*)::int AS n FROM promotion_enrolments WHERE promotion_id=$1`, [p.id]);
  if (count.n >= p.max_participants) return false;
  const inserted = await sql.exec(
    `INSERT INTO promotion_enrolments (promotion_id, participant_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`,
    [p.id, participantId],
  );
  return inserted > 0;
}

/** Eligibility for one side of one deal: enrolled, promotion still running, deal allowance left. */
export async function sideEligibility(sql: Sql, side: 'business' | 'creator', participantId: string, dealId: string | null, now = new Date()) {
  const p = await currentPromotion(sql, side, now);
  if (!p) return { eligible: false, promotionId: null as string | null, dealsRemaining: 0, enrolled: false, promotion: null };
  const enrolled = await sql.maybe(`SELECT 1 FROM promotion_enrolments WHERE promotion_id=$1 AND participant_id=$2`, [p.id, participantId]);
  const used = await sql.one<{ n: number }>(
    `SELECT count(*)::int AS n FROM promotion_redemptions WHERE promotion_id=$1 AND participant_id=$2 AND ($3::uuid IS NULL OR deal_id <> $3)`,
    [p.id, participantId, dealId],
  );
  const remaining = Math.max(0, p.max_deals_per_participant - used.n);
  return { eligible: !!enrolled && remaining > 0, promotionId: p.id, dealsRemaining: enrolled ? remaining : 0, enrolled: !!enrolled, promotion: bannerFor(p) };
}

export async function dealPromotion(sql: Sql, businessId: string, creatorId: string, dealId: string | null): Promise<PromotionEligibility> {
  const [b, c] = await Promise.all([
    sideEligibility(sql, 'business', businessId, dealId),
    sideEligibility(sql, 'creator', creatorId, dealId),
  ]);
  return { business: b.eligible, creator: c.eligible, businessPromotionId: b.promotionId, creatorPromotionId: c.promotionId };
}
