import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { businessLegalSchema, creatorLegalSchema, type AuthSession, type UaePassLinkDTO } from '@cm/shared';
import { newOpaqueToken, sha256 } from '../auth/tokens';
import type { AuthUser } from '../context';
import { audit } from '../lib/audit';
import { AppError, badRequest, notFound } from '../lib/errors';
import { iso } from '../lib/format';
import { legalProfile, legalReviewView, submitBusinessLegal, submitCreatorLegal, requestHumanReview, startIdentitySession, tryAutoVerifyBusiness, tryAutoVerifyCreator } from '../services/legal';
import { notify } from '../services/notifications';
import { privateFileUrl } from '../services/uploads';
import { parse, requireRole, requireStaff, requireUser } from '../server';
import { issueSession } from './auth';

const STATE_TTL_MINUTES = 10;
const TICKET_TTL_MINUTES = 5;

export async function legalRoutes(app: FastifyInstance) {
  const ctx = app.ctx;
  const sql = ctx.db.sql;
  const strict = { config: { rateLimit: { max: ctx.cfg.AUTH_RATE_LIMIT_MAX, timeWindow: '1 minute' } } };
  const act = (req: FastifyRequest, user: AuthUser) => ({ id: user.id, role: user.role, ip: req.ip });

  // ---------- Legal details ----------
  app.get('/legal', async (req) => {
    const user = requireRole(req, 'business', 'creator');
    return legalProfile(ctx, sql, user);
  });

  app.put('/business/legal', async (req) => {
    const user = requireRole(req, 'business');
    const input = parse(businessLegalSchema, req.body);
    await ctx.db.tx(async (tx) => {
      await submitBusinessLegal(tx, user, input);
      await audit(tx, act(req, user), 'business.legal_submitted', 'business_profile', user.businessId);
    });
    await tryAutoVerifyBusiness(ctx, user.businessId!);
    return legalProfile(ctx, sql, user);
  });

  /** After an automatic rejection: ask a person on the team to look at it. */
  app.post('/legal/request-review', async (req) => {
    const user = requireRole(req, 'business', 'creator');
    await requestHumanReview(ctx, user);
    return legalProfile(ctx, sql, user);
  });

  /** Creator starts the hosted ID check and gets the page to open. */
  app.post('/legal/identity-session', strict, async (req) => {
    const user = requireRole(req, 'creator');
    return startIdentitySession(ctx, user);
  });

  app.put('/creator/legal', async (req) => {
    const user = requireRole(req, 'creator');
    const input = parse(creatorLegalSchema, req.body);
    await ctx.db.tx(async (tx) => {
      await submitCreatorLegal(ctx, tx, user, input);
      await audit(tx, act(req, user), 'creator.legal_submitted', 'creator_profile', user.creatorId);
    });
    await tryAutoVerifyCreator(ctx, user.creatorId!);
    return legalProfile(ctx, sql, user);
  });

  // ---------- Staff review ----------
  app.get('/admin/queues/legal', async (req) => {
    requireStaff(req, 'users.review');
    const businesses = await sql.many<{ id: string; owner_user_id: string; business_name: string; legal_submitted_at: Date; is_demo: boolean }>(
      `SELECT id, owner_user_id, business_name, legal_submitted_at, is_demo FROM business_profiles
        WHERE legal_submitted_at IS NOT NULL AND verification_status='pending' ORDER BY legal_submitted_at LIMIT 100`,
    );
    const creators = await sql.many<{ id: string; user_id: string; display_name: string; legal_submitted_at: Date; is_demo: boolean }>(
      `SELECT id, user_id, display_name, legal_submitted_at, is_demo FROM creator_profiles WHERE identity_status='pending' ORDER BY legal_submitted_at LIMIT 100`,
    );
    const items = [];
    for (const b of businesses) items.push({ type: 'business' as const, id: b.id, name: b.business_name, isDemo: b.is_demo, submittedAt: iso(b.legal_submitted_at), legal: await legalReviewView(ctx, sql, b.owner_user_id, 'business') });
    for (const c of creators) items.push({ type: 'creator' as const, id: c.id, name: c.display_name, isDemo: c.is_demo, submittedAt: iso(c.legal_submitted_at), legal: await legalReviewView(ctx, sql, c.user_id, 'creator') });
    return { items };
  });

  app.post('/admin/verification-documents/:id/open', async (req) => {
    const staff = requireStaff(req, 'users.review');
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const d = await sql.maybe<{ upload_id: string; kind: string }>(`SELECT upload_id, kind FROM verification_documents WHERE id=$1`, [id]);
    if (!d) throw notFound('Document');
    await audit(sql, act(req, staff), 'verification_document.viewed', 'verification_document', id, { kind: d.kind });
    return { url: privateFileUrl(ctx, d.upload_id) };
  });

  /** Identity decision for a creator. Business decisions use POST /admin/businesses/:id/review. */
  app.post('/admin/creators/:id/identity-review', async (req) => {
    const staff = requireStaff(req, 'users.review');
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const input = parse(z.object({ decision: z.enum(['approve', 'reject']), reason: z.string().trim().max(500).optional() }), req.body);
    if (input.decision === 'reject' && !input.reason) throw badRequest('Tell the creator what to fix', { reason: 'Required' });
    await ctx.db.tx(async (tx) => {
      const c = await tx.maybe<{ user_id: string; identity_status: string }>(`SELECT user_id, identity_status FROM creator_profiles WHERE id=$1 FOR UPDATE`, [id]);
      if (!c) throw notFound('Creator');
      if (c.identity_status === 'not_submitted') throw new AppError(409, 'LEGAL_DETAILS_MISSING', 'This creator has not submitted identity details');
      const approved = input.decision === 'approve';
      await tx.exec(
        `UPDATE creator_profiles SET identity_status=$2, identity_review_note=$3, identity_reviewed_by=$4, identity_reviewed_at=now() WHERE id=$1`,
        [id, approved ? 'verified' : 'rejected', input.reason ?? null, staff.id],
      );
      await tx.exec(
        `UPDATE verification_documents SET status=$2, reviewed_by=$3, review_note=$4 WHERE user_id=$1 AND kind IN ('identity','freelance_licence') AND status='pending'`,
        [c.user_id, approved ? 'accepted' : 'rejected', staff.id, input.reason ?? null],
      );
      await notify(ctx, tx, c.user_id, 'legal_reviewed', {});
      await audit(tx, act(req, staff), `creator.identity.${input.decision}`, 'creator_profile', id, { reason: input.reason });
    });
    return { ok: true };
  });

  // ---------- UAE PASS ----------
  app.get('/auth/uaepass/config', async (): Promise<Pick<UaePassLinkDTO, 'available' | 'environment'>> => ({
    available: ctx.uaePass.available,
    environment: ctx.uaePass.environment,
  }));

  /** Starts the redirect. `link` needs a signed-in user; `sign_in` does not. */
  app.post('/auth/uaepass/start', strict, async (req) => {
    if (!ctx.uaePass.available) throw new AppError(409, 'UAEPASS_NOT_AVAILABLE', 'UAE PASS sign-in is not available yet');
    const input = parse(z.object({ purpose: z.enum(['sign_in', 'link']), channel: z.enum(['web', 'app']).default('web') }), req.body);
    const user = input.purpose === 'link' ? requireRole(req, 'business', 'creator') : null;
    const state = newOpaqueToken();
    // The verifier goes only to the caller and never through the browser redirect. Finishing
    // the flow needs it, so a ticket that is intercepted or handed to someone else is useless.
    const verifier = newOpaqueToken();
    await sql.exec(`INSERT INTO oauth_states (provider, state_hash, user_id, verifier_hash, expires_at) VALUES ('uaepass',$1,$2,$3,$4)`, [
      sha256(state), user?.id ?? null, sha256(verifier), new Date(Date.now() + STATE_TTL_MINUTES * 60_000),
    ]);
    return { url: ctx.uaePass.authorizeUrl(state, input.channel), verifier };
  });

  /**
   * Browser redirect back from UAE PASS. The outcome is never trusted from the query string:
   * the code is exchanged server-side and the app receives only a one-time ticket.
   */
  app.get('/auth/uaepass/callback', strict, async (req, reply) => {
    const q = z.object({ code: z.string().max(2000).optional(), state: z.string().max(500).optional(), error: z.string().max(200).optional() }).parse(req.query);
    const back = (params: Record<string, string>) => {
      const url = new URL(ctx.cfg.UAEPASS_APP_RETURN_URL);
      for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
      return reply.redirect(url.toString());
    };
    if (!ctx.uaePass.available) return back({ error: 'UAEPASS_NOT_AVAILABLE' });
    if (!q.state) return back({ error: 'UAEPASS_STATE_INVALID' });
    // Consume the state first and commit, so it can never be replayed even if the exchange fails.
    const st = await sql.maybe<{ id: string; user_id: string | null }>(
      `UPDATE oauth_states SET consumed_at=now() WHERE provider='uaepass' AND state_hash=$1 AND consumed_at IS NULL AND expires_at > now() RETURNING id, user_id`,
      [sha256(q.state)],
    );
    if (!st) return back({ error: 'UAEPASS_STATE_INVALID' });
    if (q.error || !q.code) return back({ error: 'UAEPASS_CANCELLED' });

    let profile;
    try {
      profile = await ctx.uaePass.exchange(q.code);
    } catch (e) {
      ctx.log.warn(`UAE PASS exchange failed: ${(e as Error).message}`);
      return back({ error: 'UAEPASS_FAILED' });
    }

    // Nothing is written to any account here. The callback only records what UAE PASS said;
    // the account is touched when the device that started the flow completes it.
    const owner = await sql.maybe<{ id: string; role: string; status: string }>(`SELECT id, role, status FROM users WHERE uaepass_uuid=$1`, [profile.uuid]);
    let resultUserId: string;
    if (st.user_id) {
      if (owner && owner.id !== st.user_id) return back({ error: 'UAEPASS_ALREADY_LINKED' });
      resultUserId = st.user_id;
    } else {
      // Sign-in: only for an account that was linked while signed in. Never matched by email.
      if (!owner) return back({ error: 'UAEPASS_NOT_LINKED' });
      if (owner.role !== 'business' && owner.role !== 'creator') return back({ error: 'UAEPASS_NOT_ALLOWED' });
      if (owner.status === 'suspended' || owner.status === 'deleted') return back({ error: 'ACCOUNT_SUSPENDED' });
      resultUserId = owner.id;
    }

    const ticket = newOpaqueToken();
    await sql.exec(
      `UPDATE oauth_states SET ticket_hash=$2, result_user_id=$3, result_uuid=$4, result_user_type=$5, result_full_name=$6, expires_at=$7 WHERE id=$1`,
      [st.id, sha256(ticket), resultUserId, profile.uuid, profile.userType, profile.fullName, new Date(Date.now() + TICKET_TTL_MINUTES * 60_000)],
    );
    return back({ ticket, purpose: st.user_id ? 'link' : 'sign_in' });
  });

  /**
   * The app that started the flow finishes it with the one-time ticket AND the verifier it was
   * given at the start. Sign-in returns a session; linking writes the link for the signed-in user.
   */
  app.post('/auth/uaepass/complete', strict, async (req): Promise<{ session: AuthSession | null; linked: boolean }> => {
    const { ticket, verifier } = parse(z.object({ ticket: z.string().min(10).max(500), verifier: z.string().min(10).max(500) }), req.body);
    const invalid = () => new AppError(400, 'UAEPASS_TICKET_INVALID', 'This sign-in link has expired. Start again.');
    const result = await ctx.db.tx(async (tx): Promise<{ session: AuthSession | null; linked: boolean } | AppError> => {
      const row = await tx.maybe<{ id: string; user_id: string | null; result_user_id: string; verifier_hash: string | null; result_uuid: string; result_user_type: string; result_full_name: string | null }>(
        `SELECT * FROM oauth_states WHERE provider='uaepass' AND ticket_hash=$1 AND expires_at > now() FOR UPDATE`,
        [sha256(ticket)],
      );
      if (!row) return invalid();
      // A ticket presented without the right verifier is burned (returned, so the burn commits).
      await tx.exec(`UPDATE oauth_states SET ticket_hash=NULL WHERE id=$1`, [row.id]);
      if (!row.verifier_hash || row.verifier_hash !== sha256(verifier)) return invalid();
      if (row.user_id) {
        // Linking only works for the signed-in user who started the link.
        const user = requireUser(req);
        if (user.id !== row.user_id) return new AppError(403, 'FORBIDDEN', 'This link belongs to a different account');
        const owner = await tx.maybe<{ id: string }>(`SELECT id FROM users WHERE uaepass_uuid=$1 FOR UPDATE`, [row.result_uuid]);
        if (owner && owner.id !== user.id) return new AppError(409, 'UAEPASS_ALREADY_LINKED', 'This UAE PASS account is already linked to a different account.');
        await tx.exec(`UPDATE users SET uaepass_uuid=$2, uaepass_user_type=$3, uaepass_full_name=$4, uaepass_linked_at=now() WHERE id=$1`, [user.id, row.result_uuid, row.result_user_type, row.result_full_name]);
        await audit(tx, { id: user.id, role: 'user', ip: req.ip }, 'user.uaepass_linked', 'user', user.id, { level: row.result_user_type });
        return { session: null, linked: true };
      }
      const u = await tx.one<{ id: string; role: string; status: string }>(`SELECT id, role, status FROM users WHERE id=$1`, [row.result_user_id]);
      if (u.status === 'suspended' || u.status === 'deleted') return new AppError(403, 'ACCOUNT_SUSPENDED', 'This account is suspended. Contact support for help.');
      await tx.exec(`UPDATE users SET uaepass_user_type=$2, uaepass_full_name=$3 WHERE id=$1`, [u.id, row.result_user_type, row.result_full_name]);
      await audit(tx, { id: u.id, role: u.role, ip: req.ip }, 'user.login_uaepass', 'user', u.id);
      return { session: await issueSession(ctx, tx, u.id, u.role, null, undefined, req.headers['user-agent']), linked: true };
    });
    if (result instanceof AppError) throw result;
    return result;
  });

  app.delete('/auth/uaepass/link', async (req, reply) => {
    const user = requireRole(req, 'business', 'creator');
    await ctx.db.tx(async (tx) => {
      await tx.exec(`UPDATE users SET uaepass_uuid=NULL, uaepass_user_type=NULL, uaepass_full_name=NULL, uaepass_linked_at=NULL WHERE id=$1`, [user.id]);
      await audit(tx, act(req, user), 'user.uaepass_unlinked', 'user', user.id);
    });
    return reply.status(204).send();
  });
}
