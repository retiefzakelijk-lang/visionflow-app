/**
 * Content delivery workflow: start work, immutable content versions, business review,
 * revision limits, live post submission/confirmation, metrics, disputes and ratings.
 */
import { DISPUTABLE_STATUSES, PLATFORMS, buildReviewChecklist, checkPostUrl, type PostLinkCheck, runContentChecks, spellCheckCandidates, type AutomatedCheckReport, type DisputeReason, type OfferTerms } from '@cm/shared';
import type { AppContext, AuthUser } from '../context';
import type { Sql } from '../db';
import { audit } from '../lib/audit';
import { track } from '../lib/analytics';
import { badRequest, conflict, forbidden } from '../lib/errors';
import { actorFor, dealParties, lockDeal, logActivity, transitionDeal, type DealRow } from './deals';
import { notify } from './notifications';
import { getSetting } from './settings';
import { assertOwnedUploads } from './uploads';

async function lockFor(sql: Sql, user: AuthUser, dealId: string, role: 'business' | 'creator') {
  const deal = await lockDeal(sql, dealId);
  const actor = actorFor(user, deal);
  if (actor.role !== role) throw forbidden(`Only the ${role} on this deal can do that`);
  if (user.status !== 'active') throw forbidden('Your account is restricted. Contact support for help.');
  return { deal, actor };
}

/**
 * After approval (UGC) or a confirmed live post, move the deal into the cash-out hold when the
 * platform allows creator cash out. Money does not move here: the creator starts the payout
 * after `payout_available_at`, or the team pays out manually when creator cash out is off.
 */
async function enterCashOutHold(ctx: AppContext, sql: Sql, deal: DealRow): Promise<DealRow> {
  const release = await getSetting(sql, 'payout_release');
  if (!release.creatorCashOut) return deal;
  const availableAt = new Date(Date.now() + release.holdDays * 86_400_000);
  return transitionDeal(sql, deal, 'release_for_payout', { userId: null, role: 'system' }, {
    description: release.holdDays
      ? `Earnings on hold until ${availableAt.toISOString().slice(0, 10)}, then the creator can cash out`
      : 'Earnings ready for the creator to cash out',
    extraSet: { payout_available_at: availableAt },
  });
}

export async function startWork(ctx: AppContext, user: AuthUser, dealId: string) {
  return ctx.db.tx(async (sql) => {
    const { deal, actor } = await lockFor(sql, user, dealId, 'creator');
    if (deal.status !== 'payment_funded') throw conflict('NOT_FUNDED', 'You can start once our payment partner confirms the payment');
    const updated = await transitionDeal(sql, deal, 'start_work', actor, { description: 'The creator started work' });
    const parties = await dealParties(sql, deal);
    await notify(ctx, sql, parties.business_user_id, 'work_started', { counterpart: parties.creator_name, reference: deal.reference }, deal.id);
    await track(sql, ctx.cfg.ANALYTICS_HASH_SECRET, 'deal_started', user.id, {});
    return updated;
  });
}

type ContentInput = { uploadIds: string[]; caption?: string | null; platform: string; note?: string | null; durationSeconds?: number | null };

/** Runs the rule checks (and spelling when enabled) against the deal's agreed terms. */
async function automatedReport(ctx: AppContext, sql: Sql, terms: OfferTerms, input: Pick<ContentInput, 'caption' | 'platform' | 'durationSeconds'>) {
  const settings = await getSetting(sql, 'content_checks');
  let spellIssues: Awaited<ReturnType<AppContext['spell']['check']>> | null = null;
  if (settings.spellCheck && input.caption?.trim()) {
    spellIssues = await ctx.spell.check(spellCheckCandidates(input.caption, terms)).catch((e: Error) => {
      ctx.log.warn(`Spell check unavailable: ${e.message}`);
      return null;
    });
  }
  const report = runContentChecks(
    terms,
    { caption: input.caption ?? null, platform: input.platform, durationSeconds: input.durationSeconds ?? null },
    { spellCheck: spellIssues ? () => spellIssues : undefined, blockOnSpelling: settings.blockOnSpelling },
  );
  return { report, settings };
}

/** Lets the creator see the report before submitting. Nothing is stored. */
export async function precheckContent(ctx: AppContext, user: AuthUser, dealId: string, input: Pick<ContentInput, 'caption' | 'platform' | 'durationSeconds'>) {
  const deal = await ctx.db.sql.one<DealRow>(`SELECT * FROM deals WHERE id=$1`, [dealId]);
  const actor = actorFor(user, deal);
  if (actor.role !== 'creator') throw forbidden('Only the creator on this deal can check content');
  if (!deal.agreed_terms) throw conflict('NO_TERMS', 'This deal has no agreed terms yet');
  const { report, settings } = await automatedReport(ctx, ctx.db.sql, deal.agreed_terms, input);
  return { report, autoDecline: settings.autoDeclineOnRuleFailures };
}

export async function submitContent(ctx: AppContext, user: AuthUser, dealId: string, input: ContentInput) {
  const result = await ctx.db.tx(async (sql) => {
    const locked = await lockFor(sql, user, dealId, 'creator');
    const actor = locked.actor;
    let deal = locked.deal;
    // Creator cannot submit paid work before funding (state machine also enforces this).
    if (deal.status === 'payment_funded') {
      deal = await transitionDeal(sql, deal, 'start_work', actor, { description: 'The creator started work' });
    }
    if (deal.status !== 'in_progress' && deal.status !== 'changes_requested') {
      throw conflict('INVALID_TRANSITION', deal.funded_at ? 'Content cannot be submitted at this stage' : 'You can submit content once the payment is confirmed');
    }
    await assertOwnedUploads(sql, input.uploadIds, user.id, ['content'], deal.id);
    const { report, settings } = await automatedReport(ctx, sql, deal.agreed_terms!, input);
    const declined = settings.autoDeclineOnRuleFailures && report.outcome === 'declined';
    const advisory = !declined && settings.aiAdvisory ? (ctx.contentAdvisor.configured ? 'pending' : 'not_configured') : 'not_requested';

    const next = await sql.one<{ v: number }>(`SELECT COALESCE(MAX(version),0)+1 AS v FROM deal_content_submissions WHERE deal_id=$1`, [deal.id]);
    await sql.exec(`UPDATE deal_content_submissions SET status='superseded' WHERE deal_id=$1 AND status NOT IN ('approved','superseded','auto_declined')`, [deal.id]);
    const sub = await sql.one<{ id: string; version: number }>(
      `INSERT INTO deal_content_submissions (deal_id, version, submitted_by, caption, platform, note, duration_seconds, status, automated_check, ai_advisory_status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id, version`,
      [deal.id, next.v, user.id, input.caption ?? null, input.platform, input.note ?? null, input.durationSeconds ?? null, declined ? 'auto_declined' : 'submitted', report, advisory],
    );
    for (const [i, id] of input.uploadIds.entries()) {
      await sql.exec(`INSERT INTO deal_content_files (submission_id, upload_id, position) VALUES ($1,$2,$3)`, [sub.id, id, i]);
      await sql.exec(`UPDATE uploads SET deal_id=$2 WHERE id=$1 AND deal_id IS NULL`, [id, deal.id]);
    }
    const parties = await dealParties(sql, deal);

    if (declined) {
      // The deal stays with the creator; no revision is used and the business is not asked to review.
      const failed = report.items.filter((i) => i.blocking && i.status === 'fail').length + (report.spelling.blocking ? 1 : 0);
      await logActivity(sql, deal.id, { userId: null, role: 'system' }, 'content_auto_declined', `Version ${sub.version} did not pass the automatic checks (${failed} to fix)`, null, null, { submissionId: sub.id });
      await notify(ctx, sql, parties.creator_user_id, 'content_declined', { reference: deal.reference, summary: `${failed} thing${failed === 1 ? '' : 's'} to change. Open the deal to see the report.` }, deal.id);
      await track(sql, ctx.cfg.ANALYTICS_HASH_SECRET, 'content_auto_declined', user.id, { version: sub.version });
      return { declined: true as const, deal, submissionId: sub.id, version: sub.version, report, reference: deal.reference, advisory };
    }

    let updated = await transitionDeal(sql, deal, 'submit_content', actor, { description: `Content version ${sub.version} submitted`, metadata: { submissionId: sub.id } });
    const wf = await getSetting(sql, 'review_workflow');
    if (!wf.platformPreReviewRequired) {
      await sql.exec(`UPDATE deal_content_submissions SET status='in_review' WHERE id=$1`, [sub.id]);
      updated = await transitionDeal(sql, updated, 'begin_business_review', { userId: null, role: 'system' }, {
        description: 'Passed the automatic checks. Waiting for the business to review',
        extraSet: { review_due_at: new Date(Date.now() + wf.businessReviewWindowHours * 3600_000) },
      });
      await notify(ctx, sql, parties.business_user_id, 'content_submitted', { counterpart: parties.creator_name, reference: deal.reference }, deal.id);
    }
    await track(sql, ctx.cfg.ANALYTICS_HASH_SECRET, 'content_submitted', user.id, { version: sub.version });
    return { declined: false as const, deal: updated, submissionId: sub.id, version: sub.version, report, reference: deal.reference, advisory };
  });

  // After commit: the full report by email, and optional advisory notes. Neither can undo the submission.
  if (result.declined) {
    await sendDeclineEmail(ctx, user, result.reference, result.version, result.report).catch((e: Error) => ctx.log.warn(`Decline email failed: ${e.message}`));
  }
  if (result.advisory === 'pending') {
    setImmediate(() => void requestAdvisory(ctx, result.submissionId));
  }
  return { declined: result.declined, deal: result.deal, submissionId: result.submissionId, version: result.version, report: result.report };
}

async function sendDeclineEmail(ctx: AppContext, user: AuthUser, reference: string, version: number, report: AutomatedCheckReport) {
  await ctx.email.send({
    to: user.email,
    template: 'content_declined',
    subject: `Video declined: ${reference} needs changes`,
    body: `Hi ${user.fullName},\n\nVersion ${version} of your content for ${reference} did not pass the automatic checks. This does not use one of your revisions.\n\n${report.summary}\n\nOpen the deal in the app to submit again.`,
  });
}

/** Optional AI notes for the business reviewer. Failures are recorded and never block anything. */
export async function requestAdvisory(ctx: AppContext, submissionId: string) {
  const sql = ctx.db.sql;
  try {
    const row = await sql.one<{ caption: string | null; platform: string; agreed_terms: OfferTerms }>(
      `SELECT s.caption, s.platform, d.agreed_terms FROM deal_content_submissions s JOIN deals d ON d.id=s.deal_id WHERE s.id=$1`,
      [submissionId],
    );
    const files = await sql.many<{ storage_key: string; mime_type: string }>(
      `SELECT u.storage_key, u.mime_type FROM deal_content_files f JOIN uploads u ON u.id=f.upload_id
        WHERE f.submission_id=$1 AND u.status='uploaded' AND u.mime_type IN ('image/jpeg','image/png','image/webp') ORDER BY f.position LIMIT 4`,
      [submissionId],
    );
    const images = [];
    for (const f of files) {
      const chunks: Buffer[] = [];
      for await (const c of await ctx.storage.get(f.storage_key)) chunks.push(Buffer.from(c as Buffer));
      const buf = Buffer.concat(chunks);
      if (buf.length > 4.5 * 1024 * 1024) continue;
      images.push({ mediaType: f.mime_type as 'image/jpeg' | 'image/png' | 'image/webp', base64: buf.toString('base64') });
    }
    const notes = await ctx.contentAdvisor.advise({ terms: row.agreed_terms, caption: row.caption, platform: row.platform, images });
    await sql.exec(`UPDATE deal_content_submissions SET ai_advisory=$2, ai_advisory_status='done' WHERE id=$1`, [submissionId, { ...notes, provider: ctx.contentAdvisor.name, createdAt: new Date().toISOString() }]);
  } catch (e) {
    ctx.log.warn(`AI advisory failed for ${submissionId}: ${(e as Error).message}`);
    await sql.exec(`UPDATE deal_content_submissions SET ai_advisory_status='failed' WHERE id=$1`, [submissionId]).catch(() => undefined);
  }
}

export async function reviewContent(
  ctx: AppContext,
  user: AuthUser,
  dealId: string,
  input:
    | { decision: 'approve'; submissionId: string; checklist: Record<string, boolean>; comment?: string | null }
    | { decision: 'request_changes'; submissionId: string; checklist: Record<string, boolean>; failedItems: string[]; comment: string; timestampSeconds?: number | null },
) {
  return ctx.db.tx(async (sql) => {
    const { deal, actor } = await lockFor(sql, user, dealId, 'business');
    const sub = await sql.maybe<{ id: string; status: string; version: number }>(
      `SELECT id, status, version FROM deal_content_submissions WHERE id=$1 AND deal_id=$2`,
      [input.submissionId, deal.id],
    );
    // A business can never review content from another deal.
    if (!sub) throw badRequest('This submission does not belong to this deal');
    if (sub.status !== 'in_review' || deal.status !== 'business_review') throw conflict('NOT_IN_REVIEW', 'This content is not waiting for your review');
    const validKeys = new Set(buildReviewChecklist(deal.agreed_terms!).map((i) => i.key));
    const parties = await dealParties(sql, deal);

    if (input.decision === 'request_changes') {
      const unknown = input.failedItems.filter((k) => !validKeys.has(k) && k !== 'other');
      if (unknown.length) throw badRequest('Unknown checklist items', { failedItems: unknown.join(', ') });
      if (deal.revisions_used >= deal.revisions_included) {
        throw conflict(
          'REVISIONS_EXHAUSTED',
          `All ${deal.revisions_included} agreed revision${deal.revisions_included === 1 ? '' : 's'} have been used. Message the creator to agree extra changes, contact support, or open a dispute.`,
        );
      }
      await sql.exec(
        `INSERT INTO deal_reviews (deal_id, submission_id, reviewer_user_id, reviewer_role, decision, checklist, failed_items, comment, timestamp_seconds)
         VALUES ($1,$2,$3,'business','request_changes',$4,$5,$6,$7)`,
        [deal.id, sub.id, user.id, input.checklist, input.failedItems, input.comment, input.timestampSeconds ?? null],
      );
      await sql.exec(`UPDATE deal_content_submissions SET status='changes_requested' WHERE id=$1`, [sub.id]);
      const updated = await transitionDeal(sql, deal, 'request_changes', actor, {
        description: `Changes requested on version ${sub.version} (revision ${deal.revisions_used + 1} of ${deal.revisions_included})`,
        extraSet: { revisions_used: deal.revisions_used + 1, review_due_at: null },
      });
      await notify(ctx, sql, parties.creator_user_id, 'revision_requested', { counterpart: parties.business_name, reference: deal.reference }, deal.id);
      await track(sql, ctx.cfg.ANALYTICS_HASH_SECRET, 'revision_requested', user.id, {});
      return updated;
    }

    await sql.exec(
      `INSERT INTO deal_reviews (deal_id, submission_id, reviewer_user_id, reviewer_role, decision, checklist, comment) VALUES ($1,$2,$3,'business','approve',$4,$5)`,
      [deal.id, sub.id, user.id, input.checklist, input.comment ?? null],
    );
    await sql.exec(`UPDATE deal_content_submissions SET status='approved' WHERE id=$1`, [sub.id]);
    let updated = await transitionDeal(sql, deal, 'approve_content', actor, {
      description: `Content version ${sub.version} approved`,
      extraSet: { review_due_at: null },
    });
    if (deal.delivery_mode === 'posted') {
      updated = await transitionDeal(sql, updated, 'require_live_post', { userId: null, role: 'system' }, {
        description: 'Waiting for the creator to publish the approved content and submit the live post link',
      });
    } else {
      updated = await enterCashOutHold(ctx, sql, updated);
    }
    await notify(ctx, sql, parties.creator_user_id, 'content_approved', { counterpart: parties.business_name, reference: deal.reference }, deal.id);
    await track(sql, ctx.cfg.ANALYTICS_HASH_SECRET, 'content_approved', user.id, {});
    return updated;
  });
}

export async function submitPostLink(
  ctx: AppContext,
  user: AuthUser,
  dealId: string,
  input: { url: string; platform: string; evidenceUploadIds: string[]; postedAt?: string | null },
) {
  return ctx.db.tx(async (sql) => {
    const { deal, actor } = await lockFor(sql, user, dealId, 'creator');
    if (deal.delivery_mode !== 'posted') throw conflict('UGC_ONLY', 'This deal is UGC-only; no public post is required');
    if (deal.status !== 'awaiting_live_post') throw conflict('INVALID_TRANSITION', 'Submit the post link after the business approves your content');
    const platform = (PLATFORMS as readonly string[]).includes(input.platform) ? (input.platform as (typeof PLATFORMS)[number]) : null;
    if (!platform) throw badRequest('Choose the platform the post is on', { platform: 'Unknown platform' });
    if (deal.agreed_terms && platform !== deal.agreed_terms.platform) {
      throw badRequest(`The agreed platform for this deal is ${deal.agreed_terms.platform}`, { platform: 'Does not match the agreed platform' });
    }
    const urlCheck = checkPostUrl(input.url, platform);
    if (urlCheck.status === 'fail') throw badRequest(urlCheck.detail!, { url: urlCheck.detail! });
    const verification = await ctx.socialVerification.verify({ url: input.url, platform });
    const linkCheck: PostLinkCheck = {
      urlStatus: 'pass',
      urlDetail: null,
      verification: verification.status,
      verificationDetail: verification.detail,
      checkedAt: new Date().toISOString(),
    };
    await assertOwnedUploads(sql, input.evidenceUploadIds, user.id, ['post_evidence'], deal.id);
    await sql.exec(
      `INSERT INTO deal_post_links (deal_id, url, platform, evidence_upload_ids, posted_at, submitted_by, link_check) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [deal.id, input.url, input.platform, input.evidenceUploadIds, input.postedAt ?? null, user.id, linkCheck],
    );
    const updated = await transitionDeal(sql, deal, 'submit_post', actor, { description: 'Live post link submitted' });
    const parties = await dealParties(sql, deal);
    await notify(ctx, sql, parties.business_user_id, 'post_submitted', { counterpart: parties.creator_name, reference: deal.reference }, deal.id);
    return updated;
  });
}

export async function reviewPostLink(ctx: AppContext, user: AuthUser, dealId: string, input: { postLinkId: string; decision: 'confirm' | 'flag'; comment?: string | null }) {
  return ctx.db.tx(async (sql) => {
    const { deal, actor } = await lockFor(sql, user, dealId, 'business');
    const link = await sql.maybe<{ id: string; status: string }>(`SELECT id, status FROM deal_post_links WHERE id=$1 AND deal_id=$2`, [input.postLinkId, deal.id]);
    if (!link || link.status !== 'submitted') throw badRequest('This post link is not awaiting confirmation');
    if (input.decision === 'flag' && !input.comment) throw badRequest('Explain what is wrong with the post', { comment: 'Required' });
    await sql.exec(`UPDATE deal_post_links SET status=$2, review_comment=$3, reviewed_by=$4, reviewed_at=now() WHERE id=$1`, [
      link.id,
      input.decision === 'confirm' ? 'confirmed' : 'flagged',
      input.comment ?? null,
      user.id,
    ]);
    const parties = await dealParties(sql, deal);
    if (input.decision === 'confirm') {
      let updated = await transitionDeal(sql, deal, 'confirm_post', actor, { description: 'The business confirmed the post is live' });
      updated = await enterCashOutHold(ctx, sql, updated);
      await notify(ctx, sql, parties.creator_user_id, 'post_confirmed', { counterpart: parties.business_name, reference: deal.reference }, deal.id);
      await track(sql, ctx.cfg.ANALYTICS_HASH_SECRET, 'post_confirmed', user.id, {});
      return updated;
    }
    return transitionDeal(sql, deal, 'flag_post', actor, { description: `The business flagged the post link: ${input.comment}` });
  });
}

export async function addMetrics(
  ctx: AppContext,
  user: AuthUser,
  dealId: string,
  input: { views?: number | null; likes?: number | null; comments?: number | null; saves?: number | null; shares?: number | null; promoCodeUses?: number | null; linkClicks?: number | null; evidenceUploadIds: string[]; capturedAt?: string | null },
) {
  return ctx.db.tx(async (sql) => {
    const deal = await lockDeal(sql, dealId);
    const actor = actorFor(user, deal);
    if (actor.role !== 'creator') throw forbidden('Only the creator can submit post stats');
    const allowed = ['live_post_submitted', 'live_post_confirmed', 'payout_pending', 'payout_processing', 'completed'];
    if (!allowed.includes(deal.status)) throw conflict('NO_LIVE_POST', 'Stats can be added after the live post is submitted');
    if (!input.evidenceUploadIds.length) throw badRequest('Add a screenshot of the post insights as evidence', { evidenceUploadIds: 'Required' });
    await assertOwnedUploads(sql, input.evidenceUploadIds, user.id, ['metrics_evidence'], deal.id);
    const row = await sql.one<{ id: string }>(
      `INSERT INTO deal_metrics_snapshots (deal_id, views, likes, comments, saves, shares, promo_code_uses, link_clicks, source, evidence_upload_ids, submitted_by, captured_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'creator_submitted',$9,$10,COALESCE($11::timestamptz, now())) RETURNING id`,
      [deal.id, input.views ?? null, input.likes ?? null, input.comments ?? null, input.saves ?? null, input.shares ?? null, input.promoCodeUses ?? null, input.linkClicks ?? null, input.evidenceUploadIds, user.id, input.capturedAt ?? null],
    );
    await logActivity(sql, deal.id, actor, 'metrics_submitted', 'The creator submitted post stats (creator provided)');
    return row;
  });
}

export async function openDispute(
  ctx: AppContext,
  user: AuthUser,
  dealId: string,
  input: { reason: DisputeReason; description: string; evidenceUploadIds: string[] },
) {
  return ctx.db.tx(async (sql) => {
    const deal = await lockDeal(sql, dealId);
    const actor = actorFor(user, deal);
    if (actor.role !== 'business' && actor.role !== 'creator') throw forbidden('Only deal parties can open a dispute');
    if (!DISPUTABLE_STATUSES.includes(deal.status)) {
      throw conflict('NOT_DISPUTABLE', 'A dispute can be opened once payment is confirmed and before the payout is sent. Contact support for other issues.');
    }
    await assertOwnedUploads(sql, input.evidenceUploadIds, user.id, ['dispute_evidence']);
    const dispute = await sql.one<{ id: string }>(
      `INSERT INTO disputes (deal_id, opened_by, opened_by_role, reason, description, status_before) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
      [deal.id, user.id, actor.role, input.reason, input.description, deal.status],
    );
    for (const id of input.evidenceUploadIds) {
      await sql.exec(`INSERT INTO dispute_evidence (dispute_id, upload_id, submitted_by) VALUES ($1,$2,$3)`, [dispute.id, id, user.id]);
    }
    const updated = await transitionDeal(sql, deal, 'open_dispute', actor, {
      description: `The ${actor.role} opened a dispute. Automated payments are paused while our team reviews it.`,
      metadata: { disputeId: dispute.id },
    });
    const parties = await dealParties(sql, deal);
    await notify(ctx, sql, parties.business_user_id, 'dispute_opened', { reference: deal.reference }, deal.id);
    await notify(ctx, sql, parties.creator_user_id, 'dispute_opened', { reference: deal.reference }, deal.id);
    await audit(sql, { id: user.id, role: actor.role }, 'dispute.opened', 'dispute', dispute.id, { dealId: deal.id, reason: input.reason });
    await track(sql, ctx.cfg.ANALYTICS_HASH_SECRET, 'dispute_opened', user.id, { reason: input.reason });
    return { deal: updated, disputeId: dispute.id };
  });
}

export async function rateDeal(ctx: AppContext, user: AuthUser, dealId: string, input: { stars: number; comment?: string | null }) {
  return ctx.db.tx(async (sql) => {
    const deal = await sql.one<DealRow>(`SELECT * FROM deals WHERE id=$1`, [dealId]);
    const actor = actorFor(user, deal);
    if (actor.role !== 'business' && actor.role !== 'creator') throw forbidden();
    if (deal.status !== 'completed') throw conflict('NOT_COMPLETED', 'You can rate a deal after it is completed');
    const r = await sql.maybe(
      `INSERT INTO deal_ratings (deal_id, rater_role, rater_user_id, stars, comment) VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING RETURNING id`,
      [deal.id, actor.role, user.id, input.stars, input.comment ?? null],
    );
    if (!r) throw conflict('ALREADY_RATED', 'You have already rated this deal');
    return r;
  });
}
