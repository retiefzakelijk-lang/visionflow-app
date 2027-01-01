/**
 * Admin console API. Every route is permission-checked through requireStaff (role + MFA
 * session + specific permission) and every privileged action is written to audit_logs.
 */
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import {
  ADMIN_PERMISSIONS,
  DEAL_STATUSES,
  adminContentReviewSchema,
  adminDisputeResolutionSchema,
  adminFinancialActionSchema,
  adminHoldSchema,
  adminNoteSchema,
  adminPermitReviewSchema,
  adminRefundSchema,
  adminReviewSchema,
  adminSessionRevokeSchema,
  adminUserActionSchema,
  feeSettingsSchema,
  helpArticleSchema,
  metricsVerifySchema,
  promotionSchema,
  reviewWorkflowSettingsSchema,
  supportReplySchema,
  validateFeeSettings,
  type AdminOverviewDTO,
  type AdminPaymentRow,
  type AdminUserRow,
  type AuditLogRow,
  type DealStatus,
} from '@cm/shared';
import type { AuthUser } from '../context';
import { audit } from '../lib/audit';
import { track } from '../lib/analytics';
import { AppError, badRequest, conflict, notFound } from '../lib/errors';
import { iso, maskReference } from '../lib/format';
import { buildDealDetail, dealParties, lockDeal, logActivity, summaryRows, toSummary, transitionDeal } from '../services/deals';
import { notify } from '../services/notifications';
import { initiatePayout, paymentMode, reconcilePayment, refundPayment, toPaymentDTO, type PaymentRow } from '../services/payments';
import { creatorProfile, businessProfileDTO, refreshCreatorSearch } from '../services/profiles';
import { enrolIfEligible } from '../services/promotions';
import { getFeatureFlags, getSetting, setSetting } from '../services/settings';
import { privateFileUrl } from '../services/uploads';
import { parse, requireStaff } from '../server';

const idParam = z.object({ id: z.string().uuid() });
const page = z.object({ cursor: z.coerce.number().int().nonnegative().default(0), limit: z.coerce.number().int().min(1).max(100).default(50) });

export async function adminRoutes(app: FastifyInstance) {
  const ctx = app.ctx;
  const sql = ctx.db.sql;
  const act = (req: FastifyRequest, user: AuthUser) => ({ id: user.id, role: user.role, ip: req.ip });

  // ---------------- Overview ----------------
  app.get('/admin/overview', async (req): Promise<AdminOverviewDTO> => {
    requireStaff(req, 'users.review');
    const r = await sql.one<Record<string, number>>(`SELECT
      (SELECT count(*) FROM users WHERE created_at > now() - interval '7 days')::int AS new_users,
      (SELECT count(*) FROM creator_profiles WHERE profile_status='pending_review')::int AS pending_creators,
      (SELECT count(*) FROM business_profiles WHERE status='pending_review')::int AS pending_businesses,
      (SELECT count(*) FROM permit_submissions WHERE status='pending')::int AS pending_permits,
      (SELECT count(*) FROM deals WHERE status NOT IN ('draft','completed','cancelled','expired','refunded'))::int AS active_deals,
      (SELECT count(*) FROM deals WHERE status IN ('content_submitted','business_review'))::int AS content_review,
      (SELECT count(*) FROM disputes WHERE status<>'resolved')::int AS open_disputes,
      (SELECT count(*) FROM payments p JOIN deals d ON d.id=p.deal_id WHERE (p.status='succeeded' AND d.status IN ('cancelled','expired'))
          OR (p.status IN ('checkout_created','processing') AND p.updated_at < now() - interval '1 hour'))::int
        + (SELECT count(*) FROM provider_events WHERE status='failed')::int
        + (SELECT count(*) FROM payouts WHERE status='failed')::int AS payments_attention,
      (SELECT count(*) FROM deals WHERE status='completed')::int AS completed,
      (SELECT COALESCE(SUM(fc.deal_price),0) FROM payments p JOIN fee_calculations fc ON fc.id=p.fee_calculation_id WHERE p.status IN ('succeeded','partially_refunded'))::bigint AS gdv,
      (SELECT COALESCE(SUM(amount),0) FROM ledger_entries WHERE account='platform_revenue')::bigint AS revenue`);
    const byStatus = await sql.many<{ status: DealStatus; count: number }>(`SELECT status, count(*)::int AS count FROM deals GROUP BY status ORDER BY count DESC`);
    return {
      newUsers7d: r.new_users!, pendingCreatorReviews: r.pending_creators!, pendingBusinessReviews: r.pending_businesses!, pendingPermitReviews: r.pending_permits!,
      activeDeals: r.active_deals!, contentAwaitingReview: r.content_review!, openDisputes: r.open_disputes!, paymentsNeedingAttention: r.payments_attention!,
      completedDeals: r.completed!, grossDealValue: r.gdv!, platformRevenue: r.revenue!, paymentMode: paymentMode(ctx), dealsByStatus: byStatus,
    };
  });

  // ---------------- Users ----------------
  app.get('/admin/users', async (req) => {
    requireStaff(req, 'users.review');
    const q = page.extend({ q: z.string().max(100).optional(), role: z.enum(['business', 'creator', 'admin', 'support']).optional(), status: z.string().max(30).optional() }).parse(req.query);
    const where = ['true'];
    const params: unknown[] = [];
    const p = (v: unknown) => (params.push(v), `$${params.length}`);
    if (q.q) {
      const t = p(`%${q.q.toLowerCase()}%`);
      where.push(`(lower(u.email::text) LIKE ${t} OR lower(u.full_name) LIKE ${t} OR u.id::text = ${p(q.q)} OR lower(b.business_name) LIKE ${t} OR lower(c.display_name) LIKE ${t}
        OR EXISTS (SELECT 1 FROM social_accounts s WHERE s.creator_id=c.id AND lower(s.handle) LIKE ${t}))`);
    }
    if (q.role) where.push(`u.role = ${p(q.role)}`);
    if (q.status) where.push(`(u.status = ${p(q.status)} OR b.status = $${params.length} OR c.profile_status = $${params.length})`);
    const rows = await sql.many<{ id: string; email: string; full_name: string; role: AdminUserRow['role']; status: AdminUserRow['status']; is_demo: boolean; created_at: Date; b_id: string | null; b_name: string | null; b_status: string | null; c_id: string | null; c_name: string | null; c_status: string | null; handle: string | null }>(
      `SELECT u.*, b.id AS b_id, b.business_name AS b_name, b.status AS b_status, c.id AS c_id, c.display_name AS c_name, c.profile_status AS c_status,
              (SELECT handle FROM social_accounts s WHERE s.creator_id=c.id ORDER BY platform LIMIT 1) AS handle
         FROM users u LEFT JOIN business_profiles b ON b.owner_user_id=u.id LEFT JOIN creator_profiles c ON c.user_id=u.id
        WHERE ${where.join(' AND ')} ORDER BY u.created_at DESC LIMIT ${q.limit + 1} OFFSET ${q.cursor}`,
      params,
    );
    const items: AdminUserRow[] = rows.slice(0, q.limit).map((r) => ({
      id: r.id, email: r.email, fullName: r.full_name, role: r.role, status: r.status, isDemo: r.is_demo, createdAt: iso(r.created_at)!,
      profileId: r.b_id ?? r.c_id, profileName: r.b_name ?? r.c_name, profileStatus: r.b_status ?? r.c_status, handle: r.handle,
    }));
    return { items, nextCursor: rows.length > q.limit ? q.cursor + q.limit : null };
  });

  app.get('/admin/users/:id', async (req) => {
    const staff = requireStaff(req, 'users.review');
    const { id } = idParam.parse(req.params);
    const u = await sql.maybe<{ id: string; email: string; full_name: string; role: string; status: string; phone: string | null; email_verified_at: Date | null; mfa_enabled_at: Date | null; permissions: string[]; is_demo: boolean; created_at: Date; deletion_requested_at: Date | null }>(
      `SELECT * FROM users WHERE id=$1`,
      [id],
    );
    if (!u) throw notFound('User');
    const b = await sql.maybe<{ id: string; review_note: string | null; trade_licence_number: string | null }>(`SELECT id, review_note, trade_licence_number FROM business_profiles WHERE owner_user_id=$1`, [id]);
    const c = await sql.maybe<{ id: string }>(`SELECT id FROM creator_profiles WHERE user_id=$1`, [id]);
    const notes = await sql.many<{ id: string; body: string; created_at: Date; author: string }>(
      `SELECT n.id, n.body, n.created_at, u.full_name AS author FROM admin_notes n JOIN users u ON u.id=n.author_user_id WHERE n.subject_type='user' AND n.subject_id=$1 ORDER BY n.created_at DESC`,
      [id],
    );
    const deals = c || b ? await summaryRows(sql, c ? 'd.creator_id=$1' : 'd.business_id=$1', [c?.id ?? b!.id], 20, 0) : [];
    return {
      user: { id: u.id, email: u.email, fullName: u.full_name, role: u.role, status: u.status, phone: u.phone, emailVerified: !!u.email_verified_at, mfaEnabled: !!u.mfa_enabled_at, permissions: u.permissions, isDemo: u.is_demo, createdAt: iso(u.created_at), deletionRequestedAt: iso(u.deletion_requested_at) },
      business: b ? { ...(await businessProfileDTO(ctx, sql, b.id)), reviewNote: b.review_note, tradeLicenceNumber: b.trade_licence_number } : null,
      creator: c ? await creatorProfile(ctx, sql, c.id, staff, true) : null,
      notes: notes.map((n) => ({ id: n.id, body: n.body, author: n.author, createdAt: iso(n.created_at) })),
      deals: await Promise.all(deals.map((d) => toSummary(ctx, d, 'admin'))),
    };
  });

  app.post('/admin/users/:id/action', async (req) => {
    const staff = requireStaff(req, 'users.suspend');
    const { id } = idParam.parse(req.params);
    const input = parse(adminUserActionSchema, req.body);
    if (id === staff.id) throw badRequest('You cannot change your own account status');
    const status = { restrict: 'restricted', suspend: 'suspended', restore: 'active' }[input.action];
    await ctx.db.tx(async (tx) => {
      const n = await tx.exec(`UPDATE users SET status=$2 WHERE id=$1 AND role IN ('business','creator')`, [id, status]);
      if (!n) throw notFound('User');
      const profileStatus = input.action === 'restore' ? 'active' : status;
      await tx.exec(`UPDATE business_profiles SET status=$2 WHERE owner_user_id=$1 AND status <> 'incomplete'`, [id, profileStatus]);
      await tx.exec(`UPDATE creator_profiles SET profile_status=$2 WHERE user_id=$1 AND profile_status NOT IN ('draft','pending_review','needs_changes')`, [id, profileStatus]);
      if (input.action === 'suspend') await tx.exec(`UPDATE refresh_tokens SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL`, [id]);
      await audit(tx, act(req, staff), `user.${input.action}`, 'user', id, { reason: input.reason });
    });
    return { ok: true, status };
  });

  // End every session of one customer (ASVS 7.4.5), for example after a reported takeover, without suspending the account.
  app.post('/admin/users/:id/sessions/revoke', async (req) => {
    const staff = requireStaff(req, 'users.suspend');
    const { id } = idParam.parse(req.params);
    const input = parse(adminSessionRevokeSchema, req.body);
    if (id === staff.id) throw badRequest('Use your own account screen to end your own sessions');
    return ctx.db.tx(async (tx) => {
      const exists = await tx.maybe(`SELECT 1 FROM users WHERE id=$1 AND role IN ('business','creator')`, [id]);
      if (!exists) throw notFound('User');
      const n = await tx.exec(`UPDATE refresh_tokens SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL`, [id]);
      await tx.exec(`UPDATE users SET token_version=token_version+1 WHERE id=$1`, [id]);
      await audit(tx, act(req, staff), 'user.sessions_revoked_by_staff', 'user', id, { reason: input.reason, count: n });
      return { ok: true, revoked: n };
    });
  });

  // ---------------- Review queues ----------------
  app.get('/admin/queues/creators', async (req) => {
    const staff = requireStaff(req, 'users.review');
    const q = z.object({ status: z.enum(['pending_review', 'needs_changes', 'active', 'draft']).default('pending_review') }).parse(req.query);
    const rows = await sql.many<{ id: string; submitted_at: Date | null }>(`SELECT id, submitted_at FROM creator_profiles WHERE profile_status=$1 ORDER BY submitted_at NULLS LAST LIMIT 100`, [q.status]);
    const items = [];
    for (const r of rows) items.push({ ...(await creatorProfile(ctx, sql, r.id, staff, true)), submittedAt: iso(r.submitted_at) });
    return { items };
  });

  app.post('/admin/creators/:id/review', async (req) => {
    const staff = requireStaff(req, 'users.review');
    const { id } = idParam.parse(req.params);
    const input = parse(adminReviewSchema, req.body);
    if (input.decision !== 'approve' && !input.reason) throw badRequest('Give the creator a reason', { reason: 'Required' });
    await ctx.db.tx(async (tx) => {
      const c = await tx.maybe<{ user_id: string; profile_status: string; permit_status: string }>(`SELECT user_id, profile_status, permit_status FROM creator_profiles WHERE id=$1 FOR UPDATE`, [id]);
      if (!c) throw notFound('Creator');
      if (c.profile_status !== 'pending_review') throw conflict('NOT_PENDING', 'This profile is not waiting for review');
      const compliance = await getSetting(tx, 'compliance');
      if (input.decision === 'approve' && compliance.requirePermitForActivation && c.permit_status !== 'verified') {
        throw conflict('PERMIT_REQUIRED', 'Platform settings require a verified permit before activation');
      }
      const status = { approve: 'active', reject: 'restricted', request_changes: 'needs_changes' }[input.decision];
      await tx.exec(
        `UPDATE creator_profiles SET profile_status=$2, review_note=$3, profile_verified_at = CASE WHEN $2='active' THEN now() ELSE profile_verified_at END WHERE id=$1`,
        [id, status, input.reason ?? null],
      );
      if (input.decision === 'approve') {
        await enrolIfEligible(tx, 'creator', id);
        await track(tx, ctx.cfg.ANALYTICS_HASH_SECRET, 'creator_profile_approved', c.user_id, {});
      }
      await notify(ctx, tx, c.user_id, 'profile_reviewed', {});
      await audit(tx, act(req, staff), `creator.review.${input.decision}`, 'creator_profile', id, { reason: input.reason });
    });
    return { ok: true };
  });

  app.get('/admin/queues/businesses', async (req) => {
    requireStaff(req, 'users.review');
    const q = z.object({ status: z.enum(['pending_review', 'active', 'restricted', 'incomplete']).default('pending_review') }).parse(req.query);
    const rows = await sql.many<{ id: string; created_at: Date; trade_licence_number: string | null; owner_email: string }>(
      `SELECT b.id, b.created_at, b.trade_licence_number, u.email AS owner_email FROM business_profiles b JOIN users u ON u.id=b.owner_user_id WHERE b.status=$1 ORDER BY b.created_at LIMIT 100`,
      [q.status],
    );
    const items = [];
    for (const r of rows) items.push({ ...(await businessProfileDTO(ctx, sql, r.id)), tradeLicenceNumber: r.trade_licence_number, ownerEmail: r.owner_email, createdAt: iso(r.created_at) });
    return { items };
  });

  app.post('/admin/businesses/:id/review', async (req) => {
    const staff = requireStaff(req, 'users.review');
    const { id } = idParam.parse(req.params);
    const input = parse(adminReviewSchema, req.body);
    if (input.decision !== 'approve' && !input.reason) throw badRequest('Give the business a reason', { reason: 'Required' });
    await ctx.db.tx(async (tx) => {
      const b = await tx.maybe<{ owner_user_id: string; legal_submitted_at: Date | null }>(`SELECT owner_user_id, legal_submitted_at FROM business_profiles WHERE id=$1 FOR UPDATE`, [id]);
      if (!b) throw notFound('Business');
      // "Verified" is a statement about the trade licence, so it needs the licence details on file.
      if (input.decision === 'approve' && !b.legal_submitted_at) {
        throw new AppError(409, 'LEGAL_DETAILS_MISSING', 'This business has not submitted its trade licence details yet');
      }
      await tx.exec(
        `UPDATE verification_documents SET status=$2, reviewed_by=$3 WHERE user_id=$1 AND kind IN ('trade_licence','signatory_id','vat_certificate') AND status='pending'`,
        [b.owner_user_id, input.decision === 'approve' ? 'accepted' : input.decision === 'reject' ? 'rejected' : 'pending', staff.id],
      );
      const status = { approve: 'active', reject: 'restricted', request_changes: 'pending_review' }[input.decision];
      const verification = { approve: 'verified', reject: 'rejected', request_changes: 'pending' }[input.decision];
      await tx.exec(`UPDATE business_profiles SET status=$2, verification_status=$3, review_note=$4 WHERE id=$1`, [id, status, verification, input.reason ?? null]);
      await notify(ctx, tx, b.owner_user_id, 'legal_reviewed', {});
      await audit(tx, act(req, staff), `business.review.${input.decision}`, 'business_profile', id, { reason: input.reason });
    });
    return { ok: true };
  });

  // ---------------- Permits ----------------
  app.get('/admin/permits', async (req) => {
    requireStaff(req, 'permits.review');
    const q = z.object({ status: z.enum(['pending', 'verified', 'rejected', 'expired', 'needs_information']).default('pending') }).parse(req.query);
    const rows = await sql.many<{ id: string; creator_id: string; display_name: string; permit_number: string | null; issuing_authority: string | null; expires_on: string | null; status: string; review_note: string | null; created_at: Date; has_document: boolean; is_demo: boolean }>(
      `SELECT p.*, c.display_name, c.is_demo, (p.document_upload_id IS NOT NULL) AS has_document FROM permit_submissions p JOIN creator_profiles c ON c.id=p.creator_id
        WHERE p.status=$1 ORDER BY p.created_at LIMIT 100`,
      [q.status],
    );
    return { items: rows.map((r) => ({ id: r.id, creatorId: r.creator_id, creatorName: r.display_name, permitNumber: r.permit_number, issuingAuthority: r.issuing_authority, expiresOn: r.expires_on, status: r.status, reviewNote: r.review_note, hasDocument: r.has_document, isDemo: r.is_demo, createdAt: iso(r.created_at) })) };
  });

  /** Sensitive document access: short-lived signed URL, every access audited. */
  app.post('/admin/permits/:id/document', async (req) => {
    const staff = requireStaff(req, 'permits.review');
    const { id } = idParam.parse(req.params);
    const p = await sql.maybe<{ document_upload_id: string | null }>(`SELECT document_upload_id FROM permit_submissions WHERE id=$1`, [id]);
    if (!p?.document_upload_id) throw notFound('Document');
    await audit(sql, act(req, staff), 'permit.document_viewed', 'permit_submission', id);
    return { url: privateFileUrl(ctx, p.document_upload_id) };
  });

  app.post('/admin/permits/:id/review', async (req) => {
    const staff = requireStaff(req, 'permits.review');
    const { id } = idParam.parse(req.params);
    const input = parse(adminPermitReviewSchema, req.body);
    if (input.decision !== 'verify' && !input.reason) throw badRequest('Add a reason for the creator', { reason: 'Required' });
    await ctx.db.tx(async (tx) => {
      const p = await tx.maybe<{ creator_id: string; status: string; expires_on: string | null }>(`SELECT * FROM permit_submissions WHERE id=$1 FOR UPDATE`, [id]);
      if (!p) throw notFound('Permit submission');
      if (input.decision === 'verify' && p.expires_on && p.expires_on < new Date().toISOString().slice(0, 10)) {
        throw conflict('PERMIT_EXPIRED', 'This permit has already expired; mark it expired instead');
      }
      const status = { verify: 'verified', reject: 'rejected', needs_information: 'needs_information', expire: 'expired' }[input.decision];
      await tx.exec(`UPDATE permit_submissions SET status=$2, reviewed_by=$3, reviewed_at=now(), review_note=$4 WHERE id=$1`, [id, status, staff.id, input.reason ?? null]);
      await tx.exec(`UPDATE creator_profiles SET permit_status=$2 WHERE id=$1`, [p.creator_id, status]);
      const c = await tx.one<{ user_id: string }>(`SELECT user_id FROM creator_profiles WHERE id=$1`, [p.creator_id]);
      await notify(ctx, tx, c.user_id, 'profile_reviewed', {});
      await audit(tx, act(req, staff), `permit.${input.decision}`, 'permit_submission', id, { reason: input.reason });
    });
    return { ok: true };
  });

  app.post('/admin/social-metrics/verify', async (req) => {
    const staff = requireStaff(req, 'users.review');
    const { snapshotId, source } = parse(metricsVerifySchema, req.body);
    if (source !== 'admin_verified') throw badRequest('Only admin verification can be recorded here');
    await ctx.db.tx(async (tx) => {
      const s = await tx.maybe<{ social_account_id: string; evidence_upload_id: string | null; followers: number; avg_views: number | null; avg_likes: number | null; avg_comments: number | null; engagement_bps: number | null; uae_audience_bps: number | null }>(
        `SELECT * FROM social_metrics_snapshots WHERE id=$1`,
        [snapshotId],
      );
      if (!s) throw notFound('Metrics snapshot');
      if (!s.evidence_upload_id) throw conflict('EVIDENCE_REQUIRED', 'Metrics can only be verified against screenshot evidence');
      // New snapshot (history is preserved) marked as admin verified.
      await tx.exec(
        `INSERT INTO social_metrics_snapshots (social_account_id, followers, avg_views, avg_likes, avg_comments, engagement_bps, uae_audience_bps, source, evidence_upload_id, verified_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,'admin_verified',$8,$9)`,
        [s.social_account_id, s.followers, s.avg_views, s.avg_likes, s.avg_comments, s.engagement_bps, s.uae_audience_bps, s.evidence_upload_id, staff.id],
      );
      const acct = await tx.one<{ creator_id: string }>(`SELECT creator_id FROM social_accounts WHERE id=$1`, [s.social_account_id]);
      await refreshCreatorSearch(tx, acct.creator_id);
      await audit(tx, act(req, staff), 'metrics.verified', 'social_metrics_snapshot', snapshotId);
    });
    return { ok: true };
  });

  app.post('/admin/evidence/:id/url', async (req) => {
    const staff = requireStaff(req, 'content.review');
    const { id } = idParam.parse(req.params);
    const u = await sql.maybe<{ purpose: string }>(`SELECT purpose FROM uploads WHERE id=$1 AND status='uploaded'`, [id]);
    // Identity and permit documents open only through their own review routes and permissions.
    if (!u || !['metrics_evidence', 'post_evidence', 'dispute_evidence', 'content', 'message_attachment'].includes(u.purpose)) throw notFound('File');
    await audit(sql, act(req, staff), 'evidence.viewed', 'upload', id, { purpose: u.purpose });
    return { url: privateFileUrl(ctx, id) };
  });

  // ---------------- Deals ----------------
  app.get('/admin/deals', async (req) => {
    requireStaff(req, 'users.review');
    const q = page.extend({ status: z.enum(DEAL_STATUSES).optional(), q: z.string().max(80).optional() }).parse(req.query);
    const where = ['true'];
    const params: unknown[] = [];
    if (q.status) {
      params.push(q.status);
      where.push(`d.status = $${params.length}`);
    }
    if (q.q) {
      params.push(`%${q.q.toLowerCase()}%`);
      where.push(`(lower(d.reference) LIKE $${params.length} OR lower(b.business_name) LIKE $${params.length} OR lower(c.display_name) LIKE $${params.length})`);
    }
    const rows = await summaryRows(sql, where.join(' AND '), params, q.limit + 1, q.cursor);
    return { items: await Promise.all(rows.slice(0, q.limit).map((r) => toSummary(ctx, r, 'admin'))), nextCursor: rows.length > q.limit ? q.cursor + q.limit : null };
  });

  app.get('/admin/deals/:id', async (req) => {
    const staff = requireStaff(req, 'users.review');
    const { id } = idParam.parse(req.params);
    const detail = await buildDealDetail(ctx, sql, id, staff);
    const activity = await sql.many<{ id: string; type: string; actor_role: string; description: string; from_status: string | null; to_status: string | null; created_at: Date }>(
      `SELECT * FROM deal_activity_events WHERE deal_id=$1 ORDER BY created_at DESC`,
      [id],
    );
    const ledger = await sql.many<{ id: string; account: string; direction: string; amount: number; entry_type: string; source: string; created_at: Date }>(
      `SELECT * FROM ledger_entries WHERE deal_id=$1 ORDER BY created_at`,
      [id],
    );
    const notes = await sql.many<{ id: string; body: string; created_at: Date; author: string }>(
      `SELECT n.id, n.body, n.created_at, u.full_name AS author FROM admin_notes n JOIN users u ON u.id=n.author_user_id WHERE n.subject_type='deal' AND n.subject_id=$1 ORDER BY n.created_at DESC`,
      [id],
    );
    const messages = await sql.many<{ id: string; sender_role: string; kind: string; body: string; created_at: Date; reported_at: Date | null }>(
      `SELECT m.id, m.sender_role, m.kind, m.body, m.created_at, m.reported_at FROM messages m JOIN conversations c ON c.id=m.conversation_id WHERE c.deal_id=$1 ORDER BY m.created_at`,
      [id],
    );
    await audit(sql, act(req, staff), 'deal.viewed', 'deal', id);
    return {
      deal: detail,
      activity: activity.map((a) => ({ id: a.id, type: a.type, actorRole: a.actor_role, description: a.description, fromStatus: a.from_status, toStatus: a.to_status, createdAt: iso(a.created_at) })),
      ledger: ledger.map((l) => ({ id: l.id, account: l.account, direction: l.direction, amount: l.amount, entryType: l.entry_type, source: l.source, createdAt: iso(l.created_at) })),
      notes: notes.map((n) => ({ id: n.id, body: n.body, author: n.author, createdAt: iso(n.created_at) })),
      messages: messages.map((m) => ({ id: m.id, senderRole: m.sender_role, kind: m.kind, body: m.body, createdAt: iso(m.created_at), reported: !!m.reported_at })),
    };
  });

  app.post('/admin/deals/:id/hold', async (req) => {
    const staff = requireStaff(req, 'disputes.manage');
    const { id } = idParam.parse(req.params);
    const { reason } = parse(adminHoldSchema, req.body);
    await ctx.db.tx(async (tx) => {
      const deal = await lockDeal(tx, id);
      await transitionDeal(tx, deal, 'hold', { userId: staff.id, role: 'admin' }, { description: `Paused by our team: ${reason}` });
      await audit(tx, act(req, staff), 'deal.hold', 'deal', id, { reason });
    });
    return buildDealDetail(ctx, sql, id, staff);
  });

  app.post('/admin/deals/:id/release-hold', async (req) => {
    const staff = requireStaff(req, 'disputes.manage');
    const { id } = idParam.parse(req.params);
    const { reason, targetStatus } = parse(adminHoldSchema, req.body);
    await ctx.db.tx(async (tx) => {
      const deal = await lockDeal(tx, id);
      await transitionDeal(tx, deal, 'release_hold', { userId: staff.id, role: 'admin' }, { description: `Hold released: ${reason}`, target: targetStatus });
      await audit(tx, act(req, staff), 'deal.release_hold', 'deal', id, { reason, targetStatus });
    });
    return buildDealDetail(ctx, sql, id, staff);
  });

  app.post('/admin/deals/:id/cancel', async (req) => {
    const staff = requireStaff(req, 'disputes.manage');
    const { id } = idParam.parse(req.params);
    const { reason } = parse(adminFinancialActionSchema, req.body);
    await ctx.db.tx(async (tx) => {
      const deal = await lockDeal(tx, id);
      const paid = await tx.maybe(`SELECT 1 FROM payments WHERE deal_id=$1 AND status IN ('succeeded','checkout_created','processing')`, [id]);
      if (paid) throw conflict('PAYMENT_EXISTS', 'Refund the payment before cancelling this deal');
      await transitionDeal(tx, deal, 'cancel', { userId: staff.id, role: 'admin' }, { description: `Cancelled by our team: ${reason}`, extraSet: { cancelled_reason: reason } });
      await audit(tx, act(req, staff), 'deal.cancel', 'deal', id, { reason });
    });
    return buildDealDetail(ctx, sql, id, staff);
  });

  /** Explicit, permissioned, confirmed, audited. Only possible when the provider supports payouts. */
  app.post('/admin/deals/:id/payout', async (req) => {
    const staff = requireStaff(req, 'finance.payout');
    const { id } = idParam.parse(req.params);
    const { reason } = parse(adminFinancialActionSchema, req.body);
    const result = await initiatePayout(ctx, staff, id, reason, req.ip);
    return { ...result, deal: await buildDealDetail(ctx, sql, id, staff) };
  });

  // ---------------- Content review ----------------
  app.get('/admin/content', async (req) => {
    requireStaff(req, 'content.review');
    const q = z.object({ status: z.enum(['submitted', 'in_review', 'platform_flagged', 'changes_requested', 'approved']).optional(), dealId: z.string().uuid().optional() }).parse(req.query);
    const rows = await sql.many<{ id: string; deal_id: string; reference: string; version: number; status: string; platform: string; caption: string | null; created_at: Date; business_name: string; creator_name: string; deal_status: string; flagged_items: string[] | null; file_ids: string[] }>(
      `SELECT s.id, s.deal_id, d.reference, s.version, s.status, s.platform, s.caption, s.created_at, b.business_name, c.display_name AS creator_name, d.status AS deal_status,
              (SELECT array_agg(DISTINCT x) FROM deal_reviews r, unnest(r.failed_items) x WHERE r.submission_id=s.id) AS flagged_items,
              ARRAY(SELECT upload_id FROM deal_content_files f WHERE f.submission_id=s.id ORDER BY position) AS file_ids
         FROM deal_content_submissions s JOIN deals d ON d.id=s.deal_id JOIN business_profiles b ON b.id=d.business_id JOIN creator_profiles c ON c.id=d.creator_id
        WHERE ($1::text IS NULL OR s.status=$1) AND ($2::uuid IS NULL OR s.deal_id=$2) ORDER BY s.created_at DESC LIMIT 100`,
      [q.status ?? null, q.dealId ?? null],
    );
    return { items: rows.map((r) => ({ id: r.id, dealId: r.deal_id, dealReference: r.reference, dealStatus: r.deal_status, version: r.version, status: r.status, platform: r.platform, caption: r.caption, businessName: r.business_name, creatorName: r.creator_name, flaggedItems: r.flagged_items ?? [], fileIds: r.file_ids, createdAt: iso(r.created_at) })) };
  });

  app.post('/admin/content/review', async (req) => {
    const staff = requireStaff(req, 'content.review');
    const input = parse(adminContentReviewSchema, req.body);
    await ctx.db.tx(async (tx) => {
      const s = await tx.maybe<{ deal_id: string; status: string; version: number }>(`SELECT deal_id, status, version FROM deal_content_submissions WHERE id=$1`, [input.submissionId]);
      if (!s) throw notFound('Submission');
      const deal = await lockDeal(tx, s.deal_id);
      await tx.exec(`INSERT INTO deal_reviews (deal_id, submission_id, reviewer_user_id, reviewer_role, decision, comment) VALUES ($1,$2,$3,'admin',$4,$5)`, [s.deal_id, input.submissionId, staff.id, input.decision, input.reason ?? null]);
      if (input.decision === 'pass') {
        if (deal.status !== 'content_submitted') throw conflict('NOT_PENDING', 'This content is not waiting for platform review');
        await tx.exec(`UPDATE deal_content_submissions SET status='in_review' WHERE id=$1`, [input.submissionId]);
        const wf = await getSetting(tx, 'review_workflow');
        await transitionDeal(tx, deal, 'platform_pass_content', { userId: staff.id, role: 'admin' }, {
          description: 'Platform review passed. Waiting for the business to review.',
          extraSet: { review_due_at: new Date(Date.now() + wf.businessReviewWindowHours * 3600_000) },
        });
        const parties = await dealParties(tx, deal);
        await notify(ctx, tx, parties.business_user_id, 'content_submitted', { counterpart: parties.creator_name, reference: deal.reference }, deal.id);
      } else if (input.decision === 'flag') {
        await tx.exec(`UPDATE deal_content_submissions SET status='platform_flagged' WHERE id=$1`, [input.submissionId]);
        await logActivity(tx, deal.id, { userId: staff.id, role: 'admin' }, 'content_flagged', `Our team flagged content version ${s.version}${input.reason ? `: ${input.reason}` : ''}`);
      } else {
        await logActivity(tx, deal.id, { userId: staff.id, role: 'admin' }, 'content_clarification', `Our team requested clarification on version ${s.version}${input.reason ? `: ${input.reason}` : ''}`);
      }
      await audit(tx, act(req, staff), `content.${input.decision}`, 'content_submission', input.submissionId, { reason: input.reason });
    });
    return { ok: true };
  });

  app.post('/admin/deal-metrics/:id/verify', async (req) => {
    const staff = requireStaff(req, 'content.review');
    const { id } = idParam.parse(req.params);
    await ctx.db.tx(async (tx) => {
      const m = await tx.maybe<Record<string, unknown> & { deal_id: string; evidence_upload_ids: string[] }>(`SELECT * FROM deal_metrics_snapshots WHERE id=$1`, [id]);
      if (!m) throw notFound('Metrics');
      if (!m.evidence_upload_ids.length) throw conflict('EVIDENCE_REQUIRED', 'Metrics can only be verified against evidence');
      await tx.exec(
        `INSERT INTO deal_metrics_snapshots (deal_id, views, likes, comments, saves, shares, promo_code_uses, link_clicks, source, evidence_upload_ids, submitted_by, verified_by, captured_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'admin_verified',$9,$10,$11,$12)`,
        [m.deal_id, m.views, m.likes, m.comments, m.saves, m.shares, m.promo_code_uses, m.link_clicks, m.evidence_upload_ids, m.submitted_by, staff.id, m.captured_at],
      );
      await audit(tx, act(req, staff), 'deal_metrics.verified', 'deal_metrics_snapshot', id);
    });
    return { ok: true };
  });

  // ---------------- Payments ----------------
  app.get('/admin/payments', async (req) => {
    requireStaff(req, 'finance.view');
    const q = page.extend({ status: z.string().max(30).optional(), attention: z.coerce.boolean().optional() }).parse(req.query);
    const rows = await sql.many<{ id: string; deal_id: string; reference: string; provider: string; provider_reference: string | null; amount: number; fee: number; currency: string; status: AdminPaymentRow['status']; provider_status: string | null; refunded: number; payout_status: string | null; webhook_status: string | null; created_at: Date; deal_status: string; updated_at: Date }>(
      `SELECT p.*, d.reference, d.status AS deal_status, fc.business_fee + fc.creator_fee AS fee,
              (SELECT COALESCE(SUM(amount),0) FROM refunds r WHERE r.payment_id=p.id AND r.status='succeeded')::bigint AS refunded,
              (SELECT status FROM payouts po WHERE po.deal_id=p.deal_id ORDER BY created_at DESC LIMIT 1) AS payout_status,
              (SELECT pe.status FROM provider_events pe WHERE pe.payload->'data'->'object'->>'reference' = p.provider_reference ORDER BY received_at DESC LIMIT 1) AS webhook_status
         FROM payments p JOIN deals d ON d.id=p.deal_id JOIN fee_calculations fc ON fc.id=p.fee_calculation_id
        WHERE ($1::text IS NULL OR p.status=$1)
          AND (NOT $2 OR (p.status='succeeded' AND d.status IN ('cancelled','expired')) OR (p.status IN ('checkout_created','processing') AND p.updated_at < now() - interval '1 hour'))
        ORDER BY p.created_at DESC LIMIT ${q.limit + 1} OFFSET ${q.cursor}`,
      [q.status ?? null, q.attention ?? false],
    );
    const items: AdminPaymentRow[] = rows.slice(0, q.limit).map((r) => ({
      id: r.id, dealId: r.deal_id, dealReference: r.reference, provider: r.provider, providerReference: maskReference(r.provider_reference), amount: r.amount, fee: r.fee,
      currency: r.currency, status: r.status, providerStatus: r.provider_status, webhookStatus: (r.webhook_status as AdminPaymentRow['webhookStatus']) ?? 'none',
      refundedAmount: r.refunded, payoutStatus: r.payout_status, createdAt: iso(r.created_at)!,
    }));
    return { items, nextCursor: rows.length > q.limit ? q.cursor + q.limit : null, mode: paymentMode(ctx) };
  });

  app.get('/admin/payments/:id', async (req) => {
    requireStaff(req, 'finance.view');
    const { id } = idParam.parse(req.params);
    const p = await sql.maybe<PaymentRow>(`SELECT * FROM payments WHERE id=$1`, [id]);
    if (!p) throw notFound('Payment');
    const refunded = await sql.one<{ total: number }>(`SELECT COALESCE(sum(amount),0)::bigint AS total FROM refunds WHERE payment_id=$1 AND status='succeeded'`, [id]);
    const [attempts, events, refunds, fee] = await Promise.all([
      sql.many(`SELECT status, provider_status, source, detail, created_at FROM payment_attempts WHERE payment_id=$1 ORDER BY created_at`, [id]),
      sql.many(`SELECT event_id, type, status, signature_valid, error, attempts, received_at, processed_at FROM provider_events WHERE payload->'data'->'object'->>'reference' = $1 ORDER BY received_at`, [p.provider_reference]),
      sql.many(`SELECT id, amount, reason, status, created_at FROM refunds WHERE payment_id=$1 ORDER BY created_at`, [id]),
      sql.one(`SELECT fc.quote FROM fee_calculations fc JOIN payments p ON p.fee_calculation_id=fc.id WHERE p.id=$1`, [id]),
    ]);
    return { id, dealId: p.deal_id, payment: toPaymentDTO(p, refunded.total), attempts, events, refunds, quote: (fee as { quote: unknown }).quote };
  });

  app.post('/admin/payments/:id/refund', async (req) => {
    const staff = requireStaff(req, 'finance.refund');
    const { id } = idParam.parse(req.params);
    const input = parse(adminRefundSchema, req.body);
    return refundPayment(ctx, staff, id, input.amount, input.reason, req.ip);
  });

  app.post('/admin/payments/:id/reconcile', async (req) => {
    const staff = requireStaff(req, 'finance.view');
    const { id } = idParam.parse(req.params);
    await audit(sql, act(req, staff), 'payment.reconcile', 'payment', id);
    return reconcilePayment(ctx, null, id, 'reconciliation');
  });

  app.get('/admin/payouts', async (req) => {
    requireStaff(req, 'finance.view');
    const rows = await sql.many<{ id: string; deal_id: string; reference: string; creator_name: string; amount: number; status: string; provider_reference: string | null; failure_reason: string | null; created_at: Date; updated_at: Date }>(
      `SELECT po.*, d.reference, c.display_name AS creator_name FROM payouts po JOIN deals d ON d.id=po.deal_id JOIN creator_profiles c ON c.id=po.creator_id ORDER BY po.created_at DESC LIMIT 200`,
    );
    const ready = await sql.many<{ id: string; reference: string; status: string; creator_name: string; account_status: string | null }>(
      `SELECT d.id, d.reference, d.status, c.display_name AS creator_name, ca.status AS account_status FROM deals d JOIN creator_profiles c ON c.id=d.creator_id
         LEFT JOIN connected_accounts ca ON ca.creator_id=d.creator_id AND ca.provider=$1
        WHERE d.status IN ('live_post_confirmed','payout_pending') OR (d.status='content_approved' AND d.delivery_mode='ugc_only') ORDER BY d.updated_at`,
      [ctx.payments.name],
    );
    return {
      items: rows.map((r) => ({ id: r.id, dealId: r.deal_id, dealReference: r.reference, creatorName: r.creator_name, amount: r.amount, status: r.status, providerReferenceMasked: maskReference(r.provider_reference), failureReason: r.failure_reason, createdAt: iso(r.created_at), updatedAt: iso(r.updated_at) })),
      readyForRelease: ready.map((r) => ({ dealId: r.id, dealReference: r.reference, dealStatus: r.status, creatorName: r.creator_name, payoutAccountStatus: r.account_status ?? 'not_started' })),
      mode: paymentMode(ctx),
    };
  });

  app.get('/admin/provider-events', async (req) => {
    requireStaff(req, 'finance.view');
    const rows = await sql.many(`SELECT id, provider, event_id, type, status, signature_valid, error, attempts, received_at, processed_at FROM provider_events ORDER BY received_at DESC LIMIT 200`);
    return { items: rows };
  });

  // ---------------- Disputes ----------------
  app.get('/admin/disputes', async (req) => {
    requireStaff(req, 'disputes.manage');
    const q = z.object({ status: z.enum(['open', 'under_review', 'resolved']).optional() }).parse(req.query);
    const rows = await sql.many<{ id: string; deal_id: string; reference: string; reason: string; status: string; opened_by_role: string; owner: string | null; created_at: Date; business_name: string; creator_name: string; outcome: string | null }>(
      `SELECT x.*, d.reference, b.business_name, c.display_name AS creator_name, u.full_name AS owner
         FROM disputes x JOIN deals d ON d.id=x.deal_id JOIN business_profiles b ON b.id=d.business_id JOIN creator_profiles c ON c.id=d.creator_id LEFT JOIN users u ON u.id=x.admin_owner_id
        WHERE ($1::text IS NULL OR x.status=$1) ORDER BY x.created_at DESC LIMIT 200`,
      [q.status ?? null],
    );
    return { items: rows.map((r) => ({ id: r.id, dealId: r.deal_id, dealReference: r.reference, reason: r.reason, status: r.status, openedByRole: r.opened_by_role, adminOwner: r.owner, businessName: r.business_name, creatorName: r.creator_name, outcome: r.outcome, createdAt: iso(r.created_at) })) };
  });

  app.get('/admin/disputes/:id', async (req) => {
    const staff = requireStaff(req, 'disputes.manage');
    const { id } = idParam.parse(req.params);
    const d = await sql.maybe<{ id: string; deal_id: string; reason: string; description: string; status: string; status_before: string; opened_by_role: string; admin_owner_id: string | null; outcome: string | null; resolution: string | null; created_at: Date; resolved_at: Date | null }>(
      `SELECT * FROM disputes WHERE id=$1`,
      [id],
    );
    if (!d) throw notFound('Dispute');
    const evidence = await sql.many<{ upload_id: string; file_name: string; mime_type: string; submitted_by: string; created_at: Date }>(
      `SELECT e.upload_id, u.file_name, u.mime_type, e.submitted_by, e.created_at FROM dispute_evidence e JOIN uploads u ON u.id=e.upload_id WHERE e.dispute_id=$1`,
      [id],
    );
    return {
      dispute: { ...d, createdAt: iso(d.created_at), resolvedAt: iso(d.resolved_at) },
      evidence: evidence.map((e) => ({ uploadId: e.upload_id, fileName: e.file_name, mimeType: e.mime_type, createdAt: iso(e.created_at) })),
      deal: await buildDealDetail(ctx, sql, d.deal_id, staff),
    };
  });

  app.post('/admin/disputes/:id/assign', async (req) => {
    const staff = requireStaff(req, 'disputes.manage');
    const { id } = idParam.parse(req.params);
    const n = await sql.exec(`UPDATE disputes SET admin_owner_id=$2, status=CASE WHEN status='open' THEN 'under_review' ELSE status END WHERE id=$1 AND status<>'resolved'`, [id, staff.id]);
    if (!n) throw notFound('Dispute');
    await audit(sql, act(req, staff), 'dispute.assigned', 'dispute', id);
    return { ok: true };
  });

  /**
   * A human decides every dispute (no automated/AI resolution). Financial outcomes additionally
   * require finance.* permissions and go through the provider.
   */
  app.post('/admin/disputes/:id/resolve', async (req) => {
    const staff = requireStaff(req, 'disputes.manage');
    const { id } = idParam.parse(req.params);
    const input = parse(adminDisputeResolutionSchema, req.body);
    const dispute = await sql.maybe<{ deal_id: string; status: string }>(`SELECT deal_id, status FROM disputes WHERE id=$1`, [id]);
    if (!dispute) throw notFound('Dispute');
    if (dispute.status === 'resolved') throw conflict('ALREADY_RESOLVED', 'This dispute is already resolved');

    // Escalation keeps the dispute open (and the payout frozen) for a senior decision.
    if (input.outcome === 'escalated') {
      await ctx.db.tx(async (tx) => {
        await tx.exec(`UPDATE disputes SET status='under_review', admin_owner_id=COALESCE(admin_owner_id,$2) WHERE id=$1`, [id, staff.id]);
        await audit(tx, act(req, staff), 'dispute.escalated', 'dispute', id, { note: input.resolution });
      });
      return { ok: true, deal: await buildDealDetail(ctx, sql, dispute.deal_id, staff) };
    }

    let refundId: string | null = null;
    if (input.outcome === 'full_refund' || input.outcome === 'partial_refund') {
      requireStaff(req, 'finance.refund');
      const payment = await sql.maybe<{ id: string; amount: number }>(`SELECT id, amount FROM payments WHERE deal_id=$1 AND status IN ('succeeded','partially_refunded')`, [dispute.deal_id]);
      if (!payment) throw conflict('NOT_REFUNDABLE', 'There is no confirmed payment to refund');
      const amount = input.outcome === 'full_refund' ? payment.amount : input.refundAmount;
      if (!amount) throw badRequest('Enter the refund amount', { refundAmount: 'Required for a partial refund' });
      if (input.outcome === 'partial_refund' && !input.targetStatus) throw badRequest('Choose where the deal continues after the partial refund', { targetStatus: 'Required' });
      const r = await refundPayment(ctx, staff, payment.id, amount, `Dispute resolution: ${input.resolution}`, req.ip);
      refundId = r.refundId;
    } else if (!input.targetStatus) {
      throw badRequest('Choose where the deal continues', { targetStatus: 'Required' });
    }

    await ctx.db.tx(async (tx) => {
      const deal = await lockDeal(tx, dispute.deal_id);
      if (deal.status === 'disputed' && input.targetStatus) {
        await transitionDeal(tx, deal, 'resolve_dispute', { userId: staff.id, role: 'admin' }, {
          description: `Dispute resolved by our team: ${input.resolution}`,
          target: input.targetStatus as DealStatus,
        });
      }
      await tx.exec(`UPDATE disputes SET status='resolved', outcome=$2, resolution=$3, refund_id=$4, resolved_by=$5, resolved_at=now(), admin_owner_id=COALESCE(admin_owner_id,$5) WHERE id=$1`, [
        id, input.outcome, input.resolution, refundId, staff.id,
      ]);
      const parties = await dealParties(tx, deal);
      await notify(ctx, tx, parties.business_user_id, 'dispute_resolved', { reference: deal.reference }, deal.id);
      await notify(ctx, tx, parties.creator_user_id, 'dispute_resolved', { reference: deal.reference }, deal.id);
      await audit(tx, act(req, staff), 'dispute.resolved', 'dispute', id, { outcome: input.outcome, targetStatus: input.targetStatus, refundId });
    });
    return { ok: true, deal: await buildDealDetail(ctx, sql, dispute.deal_id, staff) };
  });

  // ---------------- Support ----------------
  app.get('/admin/support/tickets', async (req) => {
    const staff = requireStaff(req, 'support.manage');
    const q = z.object({ status: z.enum(['open', 'pending_user', 'escalated', 'closed']).optional(), mine: z.coerce.boolean().optional(), category: z.enum(['account', 'creator_profiles', 'offers', 'payments', 'content', 'payouts', 'disputes', 'privacy', 'other']).optional() }).parse(req.query);
    const rows = await sql.many<{ id: string; reference: string; subject: string; category: string; status: string; deal_id: string | null; created_at: Date; updated_at: Date; requester_id: string; requester_name: string; requester_email: string; assignee_id: string | null; assignee_name: string | null }>(
      `SELECT t.*, u.id AS requester_id, u.full_name AS requester_name, u.email AS requester_email, a.id AS assignee_id, a.full_name AS assignee_name
         FROM support_tickets t JOIN users u ON u.id=t.requester_user_id LEFT JOIN users a ON a.id=t.assignee_user_id
        WHERE ($1::text IS NULL OR t.status=$1) AND (NOT $2 OR t.assignee_user_id=$3) AND ($4::text IS NULL OR t.category=$4) ORDER BY (t.status='escalated') DESC, t.updated_at DESC LIMIT 200`,
      [q.status ?? null, q.mine ?? false, staff.id, q.category ?? null],
    );
    return {
      items: rows.map((r) => ({
        id: r.id, reference: r.reference, subject: r.subject, category: r.category, status: r.status, dealId: r.deal_id, createdAt: iso(r.created_at), updatedAt: iso(r.updated_at),
        requester: { id: r.requester_id, name: r.requester_name, email: r.requester_email }, assignee: r.assignee_id ? { id: r.assignee_id, name: r.assignee_name } : null,
      })),
    };
  });

  app.get('/admin/support/tickets/:id', async (req) => {
    requireStaff(req, 'support.manage');
    const { id } = idParam.parse(req.params);
    const t = await sql.maybe<{ id: string; reference: string; subject: string; category: string; status: string; deal_id: string | null; created_at: Date; updated_at: Date; requester_user_id: string }>(`SELECT * FROM support_tickets WHERE id=$1`, [id]);
    if (!t) throw notFound('Ticket');
    const requester = await sql.one<{ id: string; full_name: string; email: string }>(`SELECT id, full_name, email FROM users WHERE id=$1`, [t.requester_user_id]);
    const msgs = await sql.many<{ id: string; author_role: string; full_name: string; body: string; internal: boolean; created_at: Date }>(
      `SELECT m.id, m.author_role, u.full_name, m.body, m.internal, m.created_at FROM support_messages m JOIN users u ON u.id=m.author_user_id WHERE m.ticket_id=$1 ORDER BY m.created_at`,
      [id],
    );
    let deal = null;
    if (t.deal_id) {
      // Support sees non-sensitive deal status only (spec §3.5).
      const d = await sql.one<{ reference: string; status: string; agreed_price: number | null }>(`SELECT reference, status, agreed_price FROM deals WHERE id=$1`, [t.deal_id]);
      deal = { id: t.deal_id, reference: d.reference, status: d.status, agreedPrice: d.agreed_price };
    }
    return {
      id: t.id, reference: t.reference, subject: t.subject, category: t.category, status: t.status, dealId: t.deal_id, createdAt: iso(t.created_at), updatedAt: iso(t.updated_at),
      requester: { id: requester.id, name: requester.full_name, email: requester.email },
      messages: msgs.map((m) => ({ id: m.id, authorRole: m.author_role, authorName: m.full_name, body: m.body, internal: m.internal, createdAt: iso(m.created_at) })),
      deal,
    };
  });

  app.post('/admin/support/tickets/:id/reply', async (req) => {
    const staff = requireStaff(req, 'support.manage');
    const { id } = idParam.parse(req.params);
    const body = supportReplySchema.extend({ internal: z.boolean().default(false), status: z.enum(['open', 'pending_user', 'escalated', 'closed']).optional() }).parse(req.body);
    await ctx.db.tx(async (tx) => {
      const t = await tx.maybe<{ requester_user_id: string; reference: string }>(`SELECT requester_user_id, reference FROM support_tickets WHERE id=$1`, [id]);
      if (!t) throw notFound('Ticket');
      await tx.exec(`INSERT INTO support_messages (ticket_id, author_user_id, author_role, body, internal) VALUES ($1,$2,$3,$4,$5)`, [id, staff.id, staff.role, body.body, body.internal]);
      await tx.exec(`UPDATE support_tickets SET status=COALESCE($2, CASE WHEN $3 THEN status ELSE 'pending_user' END), assignee_user_id=COALESCE(assignee_user_id,$4) WHERE id=$1`, [id, body.status ?? null, body.internal, staff.id]);
      if (!body.internal) await notify(ctx, tx, t.requester_user_id, 'support_reply', { reference: t.reference });
      await audit(tx, act(req, staff), 'support.reply', 'support_ticket', id, { internal: body.internal });
    });
    return { ok: true };
  });

  // ---------------- Settings ----------------
  app.get('/admin/settings', async (req) => {
    requireStaff(req, 'settings.manage');
    const [fees, reviewWorkflow, brand, legal, compliance, contentChecks, payoutRelease, flags, matching, assistant] = await Promise.all([
      getSetting(sql, 'fees'), getSetting(sql, 'review_workflow'), getSetting(sql, 'brand'), getSetting(sql, 'legal'), getSetting(sql, 'compliance'),
      getSetting(sql, 'content_checks'), getSetting(sql, 'payout_release'), getFeatureFlags(sql), getSetting(sql, 'matching'), getSetting(sql, 'assistant'),
    ]);
    const flagRows = await sql.many(`SELECT key, enabled, description FROM feature_flags ORDER BY key`);
    return { fees, reviewWorkflow, brand, legal, compliance, contentChecks, payoutRelease, matching, assistant, aiAdvisoryConfigured: ctx.contentAdvisor.configured, featureFlags: flags, featureFlagDetails: flagRows, paymentMode: paymentMode(ctx), provider: ctx.payments.name };
  });

  app.put('/admin/settings/fees', async (req) => {
    const staff = requireStaff(req, 'settings.manage');
    const input = parse(feeSettingsSchema, req.body);
    try {
      validateFeeSettings(input);
    } catch (e) {
      throw badRequest((e as Error).message);
    }
    const before = await getSetting(sql, 'fees');
    await ctx.db.tx(async (tx) => {
      await setSetting(tx, 'fees', input, staff.id);
      await audit(tx, act(req, staff), 'settings.fees_updated', 'platform_settings', null, { before, after: input });
    });
    return input;
  });

  app.put('/admin/settings/review-workflow', async (req) => {
    const staff = requireStaff(req, 'settings.manage');
    const input = parse(reviewWorkflowSettingsSchema, req.body);
    await ctx.db.tx(async (tx) => {
      await setSetting(tx, 'review_workflow', input, staff.id);
      await audit(tx, act(req, staff), 'settings.review_workflow_updated', 'platform_settings', null, { after: input });
    });
    return input;
  });

  const simpleSetting = (key: 'brand' | 'legal' | 'compliance' | 'content_checks' | 'matching' | 'assistant' | 'engagement', schema: z.ZodType) =>
    app.put(`/admin/settings/${key}`, async (req) => {
      const staff = requireStaff(req, 'settings.manage');
      const input = parse(schema, req.body);
      await ctx.db.tx(async (tx) => {
        await setSetting(tx, key, input, staff.id);
        await audit(tx, act(req, staff), `settings.${key}_updated`, 'platform_settings', null, { after: input as Record<string, unknown> });
      });
      return input;
    });
  simpleSetting('brand', z.object({ name: z.string().min(2).max(60), supportEmail: z.string().email(), primaryColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/), accentColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
    // Our own pages. Leave a link empty to hide its icon. Only https links are accepted.
    social: z.object(Object.fromEntries(['website', 'instagram', 'tiktok', 'whatsapp', 'x'].map((k) => [k, z.union([z.literal(''), z.string().url().max(300).refine((u) => u.startsWith('https://'), 'Use an https link')]).default('')]))).default({}) }));
  simpleSetting('legal', z.object({ termsUrl: z.string().url(), privacyUrl: z.string().url(), refundPolicyUrl: z.string().url(), disclosureGuidance: z.string().max(2000), permitRequirement: z.string().max(200), companyName: z.string().max(160).default(''), companyAddress: z.string().max(300).default(''), governingLaw: z.string().max(200).default(''), disputeCourts: z.string().max(200).default(''), reviewedByLawyer: z.boolean().default(false) }));
  simpleSetting('engagement', z.object({ marketingEmailsPerWeek: z.number().int().min(0).max(7), matchPushesPerWeek: z.number().int().min(0).max(7), matchMinScore: z.number().int().min(40).max(100) }));
  simpleSetting('compliance', z.object({ requirePermitForActivation: z.boolean(), showPermitStatusPublicly: z.boolean(), requireBusinessReviewBeforeOffers: z.boolean(), requireBusinessVerificationToPay: z.boolean().default(true), requireCreatorIdentityForPayout: z.boolean().default(true), minimumCreatorAge: z.number().int().min(18).max(25).default(18), requirePhoneVerification: z.boolean().default(true), requireLicenceBeforeOffers: z.boolean().default(true), requireCreatorPhoto: z.boolean().default(true), autoApproveLicenceFromFile: z.boolean().default(true), idDocumentRetentionDays: z.number().int().min(0).max(3650).default(30), outboundMessageRetentionDays: z.number().int().min(0).max(3650).default(0) }));

  simpleSetting('content_checks', z.object({ autoDeclineOnRuleFailures: z.boolean(), spellCheck: z.boolean(), blockOnSpelling: z.boolean(), aiAdvisory: z.boolean() }));

  simpleSetting('matching', z.object({ aiBriefReading: z.boolean() }));
  simpleSetting('assistant', z.object({ aiAnswers: z.boolean() }));

  // When creators can cash out moves money, so it needs the explicit payout permission too.
  app.put('/admin/settings/payout_release', async (req) => {
    const staff = requireStaff(req, 'settings.manage');
    requireStaff(req, 'finance.payout');
    const input = parse(z.object({ creatorCashOut: z.boolean(), holdDays: z.number().int().min(0).max(30), reason: z.string().trim().min(5).max(500) }), req.body);
    const { reason, ...value } = input;
    const before = await getSetting(sql, 'payout_release');
    await ctx.db.tx(async (tx) => {
      await setSetting(tx, 'payout_release', value, staff.id);
      await audit(tx, act(req, staff), 'settings.payout_release_updated', 'platform_settings', null, { before, after: value, reason });
    });
    return value;
  });

  app.put('/admin/feature-flags/:key', async (req) => {
    const staff = requireStaff(req, 'settings.manage');
    const { key } = z.object({ key: z.string().max(60) }).parse(req.params);
    const { enabled } = z.object({ enabled: z.boolean() }).parse(req.body);
    if (key === 'arabic_ui' && enabled) throw conflict('NOT_READY', 'Arabic UI cannot be enabled until every screen, message and notification is translated and tested');
    const n = await sql.exec(`UPDATE feature_flags SET enabled=$2, updated_at=now() WHERE key=$1`, [key, enabled]);
    if (!n) throw notFound('Feature flag');
    await audit(sql, act(req, staff), 'settings.feature_flag', 'feature_flag', null, { key, enabled });
    return { key, enabled };
  });

  app.get('/admin/promotions', async (req) => {
    requireStaff(req, 'settings.manage');
    const rows = await sql.many(
      `SELECT p.*, (SELECT count(*)::int FROM promotion_enrolments e WHERE e.promotion_id=p.id) AS enrolled,
              (SELECT count(*)::int FROM promotion_redemptions r WHERE r.promotion_id=p.id) AS redemptions,
              (SELECT COALESCE(SUM(amount_waived),0)::bigint FROM promotion_redemptions r WHERE r.promotion_id=p.id) AS amount_waived
         FROM promotion_campaigns p ORDER BY p.created_at DESC`,
    );
    return { items: rows };
  });

  app.post('/admin/promotions', async (req, reply) => {
    const staff = requireStaff(req, 'settings.manage');
    const input = parse(promotionSchema, req.body);
    if (new Date(input.endsAt) <= new Date(input.startsAt)) throw badRequest('End date must be after start date', { endsAt: 'Check dates' });
    const row = await sql.one<{ id: string }>(
      `INSERT INTO promotion_campaigns (name, side, max_participants, max_deals_per_participant, starts_at, ends_at, active) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
      [input.name, input.side, input.maxParticipants, input.maxDealsPerParticipant, input.startsAt, input.endsAt, input.active],
    );
    await audit(sql, act(req, staff), 'promotion.created', 'promotion_campaign', row.id, input);
    return reply.status(201).send({ id: row.id });
  });

  app.put('/admin/promotions/:id', async (req) => {
    const staff = requireStaff(req, 'settings.manage');
    const { id } = idParam.parse(req.params);
    const input = parse(promotionSchema, req.body);
    const n = await sql.exec(
      `UPDATE promotion_campaigns SET name=$2, side=$3, max_participants=$4, max_deals_per_participant=$5, starts_at=$6, ends_at=$7, active=$8 WHERE id=$1`,
      [id, input.name, input.side, input.maxParticipants, input.maxDealsPerParticipant, input.startsAt, input.endsAt, input.active],
    );
    if (!n) throw notFound('Promotion');
    await audit(sql, act(req, staff), 'promotion.updated', 'promotion_campaign', id, input);
    return { ok: true };
  });

  app.get('/admin/categories', async (req) => {
    requireStaff(req, 'settings.manage');
    return { items: await sql.many(`SELECT id, slug, name, position, active FROM categories ORDER BY position`) };
  });

  app.put('/admin/categories/:slug', async (req) => {
    const staff = requireStaff(req, 'settings.manage');
    const { slug } = z.object({ slug: z.string().regex(/^[a-z0-9-]+$/).max(60) }).parse(req.params);
    const input = z.object({ name: z.string().min(2).max(60), position: z.number().int().min(0), active: z.boolean() }).parse(req.body);
    await sql.exec(
      `INSERT INTO categories (slug, name, position, active) VALUES ($1,$2,$3,$4) ON CONFLICT (slug) DO UPDATE SET name=$2, position=$3, active=$4`,
      [slug, input.name, input.position, input.active],
    );
    await audit(sql, act(req, staff), 'settings.category', 'category', null, { slug, ...input });
    return { slug, ...input };
  });

  app.get('/admin/cities', async (req) => {
    requireStaff(req, 'settings.manage');
    return { items: await sql.many(`SELECT id, emirate, name, active FROM cities ORDER BY emirate, name`) };
  });

  app.get('/admin/notification-templates', async (req) => {
    requireStaff(req, 'settings.manage');
    return { items: await sql.many(`SELECT type, title, body, updated_at FROM notification_templates ORDER BY type`) };
  });

  app.put('/admin/notification-templates/:type', async (req) => {
    const staff = requireStaff(req, 'settings.manage');
    const { type } = z.object({ type: z.string().max(60) }).parse(req.params);
    const input = z.object({ title: z.string().min(2).max(80), body: z.string().min(2).max(300) }).parse(req.body);
    const n = await sql.exec(`UPDATE notification_templates SET title=$2, body=$3, updated_at=now() WHERE type=$1`, [type, input.title, input.body]);
    if (!n) throw notFound('Template');
    await audit(sql, act(req, staff), 'settings.notification_template', 'notification_template', null, { type });
    return { type, ...input };
  });

  app.get('/admin/help-articles', async (req) => {
    requireStaff(req, 'support.manage');
    return { items: await sql.many(`SELECT id, slug, category, title, body, published, updated_at FROM help_articles ORDER BY category, title`) };
  });

  app.put('/admin/help-articles', async (req) => {
    const staff = requireStaff(req, 'support.manage');
    const input = parse(helpArticleSchema, req.body);
    await sql.exec(
      `INSERT INTO help_articles (slug, category, title, body, published) VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (slug) DO UPDATE SET category=$2, title=$3, body=$4, published=$5`,
      [input.slug, input.category, input.title, input.body, input.published],
    );
    await audit(sql, act(req, staff), 'help_article.saved', 'help_article', null, { slug: input.slug });
    return input;
  });

  // ---------------- Notes, reports, audit ----------------
  app.post('/admin/notes', async (req, reply) => {
    const staff = requireStaff(req, 'users.review');
    const input = parse(adminNoteSchema, req.body);
    const row = await sql.one<{ id: string }>(`INSERT INTO admin_notes (author_user_id, subject_type, subject_id, body) VALUES ($1,$2,$3,$4) RETURNING id`, [staff.id, input.subjectType, input.subjectId, input.body]);
    await audit(sql, act(req, staff), 'admin_note.created', input.subjectType, input.subjectId);
    return reply.status(201).send({ id: row.id });
  });

  app.get('/admin/reports', async (req) => {
    requireStaff(req, 'users.review');
    const rows = await sql.many(
      `SELECT r.id, r.target_type, r.target_id, r.reason, r.status, r.created_at, u.email AS reporter_email FROM reports r JOIN users u ON u.id=r.reporter_user_id ORDER BY r.created_at DESC LIMIT 200`,
    );
    return { items: rows };
  });

  app.post('/admin/reports/:id', async (req) => {
    const staff = requireStaff(req, 'users.review');
    const { id } = idParam.parse(req.params);
    const { status } = z.object({ status: z.enum(['actioned', 'dismissed']) }).parse(req.body);
    const n = await sql.exec(`UPDATE reports SET status=$2 WHERE id=$1`, [id, status]);
    if (!n) throw notFound('Report');
    await audit(sql, act(req, staff), `report.${status}`, 'report', id);
    return { ok: true };
  });

  app.get('/admin/audit-logs', async (req) => {
    requireStaff(req, 'audit.view');
    const q = page.extend({ action: z.string().max(80).optional(), subjectId: z.string().uuid().optional(), actorId: z.string().uuid().optional() }).parse(req.query);
    const rows = await sql.many<{ id: string; actor_user_id: string | null; email: string | null; actor_role: string; action: string; subject_type: string; subject_id: string | null; metadata: Record<string, unknown>; ip: string | null; created_at: Date }>(
      `SELECT a.*, u.email FROM audit_logs a LEFT JOIN users u ON u.id=a.actor_user_id
        WHERE ($1::text IS NULL OR a.action LIKE $1 || '%') AND ($2::uuid IS NULL OR a.subject_id=$2) AND ($3::uuid IS NULL OR a.actor_user_id=$3)
        ORDER BY a.created_at DESC LIMIT ${q.limit + 1} OFFSET ${q.cursor}`,
      [q.action ?? null, q.subjectId ?? null, q.actorId ?? null],
    );
    const items: AuditLogRow[] = rows.slice(0, q.limit).map((r) => ({
      id: r.id, actorId: r.actor_user_id, actorEmail: r.email, actorRole: r.actor_role, action: r.action, subjectType: r.subject_type, subjectId: r.subject_id, metadata: r.metadata, ip: r.ip, createdAt: iso(r.created_at)!,
    }));
    return { items, nextCursor: rows.length > q.limit ? q.cursor + q.limit : null };
  });

  app.get('/admin/staff', async (req) => {
    requireStaff(req, 'settings.manage');
    const rows = await sql.many(`SELECT id, email, full_name, role, permissions, (mfa_enabled_at IS NOT NULL) AS mfa_enabled, status FROM users WHERE role IN ('admin','support') ORDER BY created_at`);
    return { items: rows, allPermissions: ADMIN_PERMISSIONS };
  });

  app.get('/admin/whoami', async (req) => {
    const staff = requireStaff(req, 'support.manage');
    return { id: staff.id, email: staff.email, fullName: staff.fullName, role: staff.role, permissions: staff.permissions, mfa: staff.mfa };
  });

}
