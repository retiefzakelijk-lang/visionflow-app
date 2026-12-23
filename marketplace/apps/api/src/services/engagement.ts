import { createHmac, timingSafeEqual } from 'node:crypto';
import type { AppContext } from '../context';
import { notify } from './notifications';
import { getSetting } from './settings';
import { recommendedBusinesses } from './matching';

/**
 * Contact that nobody asked for in the moment: "good match" pushes and marketing email.
 * Both are limited per person per week (admin setting), both respect the person's choices, and
 * both are recorded so a limit cannot be exceeded by a retry. Deal and account messages
 * (offers, payments, verification) do not come through here and are not limited.
 */

/** Signed link target so an unsubscribe needs no sign-in and cannot be guessed. */
export function unsubscribeToken(ctx: AppContext, userId: string): string {
  return createHmac('sha256', `cm-unsub:${ctx.cfg.JWT_SECRET}`).update(userId).digest('hex');
}
export function checkUnsubscribeToken(ctx: AppContext, userId: string, token: string): boolean {
  const a = Buffer.from(unsubscribeToken(ctx, userId));
  const b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}
/** Stops product news for one person and records the address so no marketing mail is sent to it. */
export async function unsubscribeUser(ctx: AppContext, userId: string): Promise<void> {
  await ctx.db.sql.exec(`UPDATE users SET marketing_consent=false WHERE id=$1`, [userId]);
  await ctx.db.sql.exec(
    `INSERT INTO email_suppressions (email, reason, detail) SELECT lower(email),'unsubscribed','unsubscribe link' FROM users WHERE id=$1 ON CONFLICT (email) DO NOTHING`,
    [userId],
  );
}
export function unsubscribeUrl(ctx: AppContext, userId: string): string {
  return `${ctx.cfg.PUBLIC_API_URL}/v1/unsubscribe?u=${userId}&t=${unsubscribeToken(ctx, userId)}`;
}

/** One strong match per creator at most, and never the same business twice. */
export async function sendMatchPushes(ctx: AppContext): Promise<number> {
  const { matchPushesPerWeek, matchMinScore } = await getSetting(ctx.db.sql, 'engagement');
  if (matchPushesPerWeek <= 0) return 0;
  const creators = await ctx.db.sql.many<{ user_id: string; creator_id: string }>(
    `SELECT c.user_id, c.id AS creator_id
       FROM creator_profiles c JOIN users u ON u.id = c.user_id
      WHERE c.profile_status = 'active' AND u.status = 'active'
        AND EXISTS (SELECT 1 FROM push_tokens t WHERE t.user_id = c.user_id)
        AND COALESCE((SELECT (np.push->>'perfect_match')::boolean FROM notification_preferences np WHERE np.user_id = c.user_id), true)
        AND (SELECT count(*) FROM match_pushes m WHERE m.user_id = c.user_id AND m.created_at > now() - interval '7 days') < $1
        AND NOT EXISTS (SELECT 1 FROM match_pushes m WHERE m.user_id = c.user_id AND m.created_at > now() - interval '20 hours')
      ORDER BY (SELECT max(created_at) FROM match_pushes m WHERE m.user_id = c.user_id) NULLS FIRST
      LIMIT 200`,
    [matchPushesPerWeek],
  );
  let sent = 0;
  for (const c of creators) {
    try {
      const sent_before = await ctx.db.sql.many<{ business_id: string }>(`SELECT business_id FROM match_pushes WHERE user_id=$1`, [c.user_id]);
      const seen = new Set(sent_before.map((r) => r.business_id));
      const pick = (await recommendedBusinesses(ctx, c.creator_id)).find((b) => b.score >= matchMinScore && !seen.has(b.id) && !b.isDemo);
      if (!pick) continue;
      // Record first: if sending fails the person is not pushed twice for the same business.
      await ctx.db.sql.exec(`INSERT INTO match_pushes (user_id, business_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`, [c.user_id, pick.id]);
      await notify(ctx, ctx.db.sql, c.user_id, 'perfect_match', { name: pick.businessName, reason: pick.reasons[0] ?? 'It fits what you post.' });
      sent += 1;
    } catch (e) {
      ctx.log.error(String(e));
    }
  }
  return sent;
}

/** Plain, factual email to people who opted in. Always has an unsubscribe link and the company details. */
export async function sendMarketingEmails(ctx: AppContext): Promise<number> {
  const { marketingEmailsPerWeek } = await getSetting(ctx.db.sql, 'engagement');
  if (marketingEmailsPerWeek <= 0) return 0;
  const legal = await getSetting(ctx.db.sql, 'legal');
  const brand = await getSetting(ctx.db.sql, 'brand');
  const gapHours = Math.floor((7 * 24) / marketingEmailsPerWeek);
  const users = await ctx.db.sql.many<{ id: string; email: string; full_name: string; role: 'business' | 'creator' }>(
    `SELECT u.id, u.email, u.full_name, u.role FROM users u
      WHERE u.marketing_consent AND u.status='active' AND u.email_verified_at IS NOT NULL AND u.role IN ('business','creator')
        AND NOT EXISTS (SELECT 1 FROM marketing_sends m WHERE m.user_id=u.id AND m.sent_at > now() - make_interval(hours => $1::int))
      ORDER BY (SELECT max(sent_at) FROM marketing_sends m WHERE m.user_id=u.id) NULLS FIRST
      LIMIT 200`,
    [gapHours],
  );
  if (!users.length) return 0;
  const creators = Number((await ctx.db.sql.one<{ n: string }>(`SELECT count(*)::text AS n FROM creator_profiles WHERE profile_status='active' AND is_demo=false`)).n);
  const businesses = Number((await ctx.db.sql.one<{ n: string }>(`SELECT count(*)::text AS n FROM business_profiles WHERE status='active' AND is_demo=false`)).n);
  let sent = 0;
  for (const u of users) {
    const first = u.full_name.split(' ')[0] ?? '';
    const line =
      u.role === 'business'
        ? `${creators} creator${creators === 1 ? ' is' : 's are'} on ${brand.name} and open to work. Open the app and tap Find my match to see who fits your next campaign.`
        : `${businesses} business${businesses === 1 ? ' is' : 'es are'} on ${brand.name} looking for creators. Open the app to see the ones that fit what you post.`;
    const body = [
      `Hi ${first},`,
      '',
      line,
      '',
      `You get this because you chose to receive product news. Stop these emails any time: ${unsubscribeUrl(ctx, u.id)}`,
      '',
      [legal.companyName, legal.companyAddress].filter(Boolean).join(', '),
    ].join('\n');
    try {
      // Record first so a failure is not retried in a loop.
      await ctx.db.sql.exec(`INSERT INTO marketing_sends (user_id) VALUES ($1)`, [u.id]);
      await ctx.email.send({ to: u.email, template: 'marketing_digest', subject: `News from ${brand.name}`, body, unsubscribeUrl: unsubscribeUrl(ctx, u.id) });
      sent += 1;
    } catch (e) {
      ctx.log.error(String(e));
    }
  }
  return sent;
}

/** Runs both, only between 10:00 and 20:00 Dubai time. */
export async function runEngagementOnce(ctx: AppContext, now = new Date()): Promise<{ pushes: number; emails: number }> {
  const hour = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hour12: false, timeZone: 'Asia/Dubai' }).format(now));
  if (hour < 10 || hour >= 20) return { pushes: 0, emails: 0 };
  return { pushes: await sendMatchPushes(ctx), emails: await sendMarketingEmails(ctx) };
}
