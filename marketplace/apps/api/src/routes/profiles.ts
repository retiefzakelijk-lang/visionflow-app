import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  businessPreferencesSchema,
  businessProfileSchema,
  creatorProfileSchema,
  engagementBps,
  notificationPrefsSchema,
  packageSchema,
  permitSubmissionSchema,
  portfolioItemSchema,
  pushTokenSchema,
  socialAccountSchema,
} from '@cm/shared';
import { audit } from '../lib/audit';
import { track } from '../lib/analytics';
import { AppError, badRequest, conflict, forbidden, notFound } from '../lib/errors';
import { deleteAccount, exportAccountData } from '../services/account';
import { checkUnsubscribeToken, unsubscribeUser } from '../services/engagement';
import { payoutOnboarding } from '../services/payments';
import {
  businessProfileDTO,
  categoryIdsForSlugs,
  creatorProfile,
  meDTO,
  refreshCreatorSearch,
} from '../services/profiles';
import { enrolIfEligible } from '../services/promotions';
import { getSetting } from '../services/settings';
import { assertOwnedUploads } from '../services/uploads';
import { parse, requireRole, requireUser } from '../server';

const idParam = z.object({ id: z.string().uuid() });

export async function profileRoutes(app: FastifyInstance) {
  const ctx = app.ctx;

  // ---------- Business ----------
  app.put('/business/profile', async (req) => {
    const user = requireRole(req, 'business');
    const input = parse(businessProfileSchema, req.body);
    await ctx.db.tx(async (sql) => {
      const [cat] = await categoryIdsForSlugs(sql, [input.categorySlug]);
      if (!cat) throw badRequest('Choose a category', { categorySlug: 'Unknown category' });
      if (input.logoUploadId) await assertOwnedUploads(sql, [input.logoUploadId], user.id, ['logo']);
      const values = [
        user.id, input.businessName, input.businessType, cat.id, input.description ?? null, input.websiteUrl ?? null,
        input.instagramHandle ?? null, input.tiktokHandle ?? null, input.countryCode, input.emirate, input.city, input.area ?? null,
        input.businessEmail ?? null, input.businessPhone ?? null, input.logoUploadId ?? null, input.tradeLicenceNumber ?? null,
      ];
      const existing = await sql.maybe<{ id: string }>(`SELECT id FROM business_profiles WHERE owner_user_id=$1`, [user.id]);
      if (existing) {
        await sql.exec(
          `UPDATE business_profiles SET business_name=$2, business_type=$3, category_id=$4, description=$5, website_url=$6, instagram_handle=$7,
             tiktok_handle=$8, country_code=$9, emirate=$10, city=$11, area=$12, business_email=$13, business_phone=$14,
             logo_upload_id=COALESCE($15, logo_upload_id), trade_licence_number=COALESCE($16, trade_licence_number) WHERE owner_user_id=$1`,
          values,
        );
      } else {
        const b = await sql.one<{ id: string }>(
          `INSERT INTO business_profiles (owner_user_id, business_name, business_type, category_id, description, website_url, instagram_handle, tiktok_handle,
             country_code, emirate, city, area, business_email, business_phone, logo_upload_id, trade_licence_number, status)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,'pending_review') RETURNING id`,
          values,
        );
        await sql.exec(`INSERT INTO business_members (business_id, user_id, role) VALUES ($1,$2,'owner')`, [b.id, user.id]);
      }
    });
    return meDTO(ctx, user.id);
  });

  app.put('/business/preferences', async (req) => {
    const user = requireRole(req, 'business');
    const input = parse(businessPreferencesSchema, req.body);
    if (!user.businessId) throw conflict('PROFILE_REQUIRED', 'Complete your business details first');
    await ctx.db.tx(async (sql) => {
      const first = await sql.one<{ onboarding_completed_at: Date | null }>(
        `UPDATE business_profiles SET marketing_goal=$2, preferred_categories=$3, budget_min=$4, budget_max=$5, preferred_platforms=$6, preferred_emirates=$7, target_market=COALESCE($8, target_market),
           onboarding_completed_at=COALESCE(onboarding_completed_at, now())
         WHERE id=$1 RETURNING onboarding_completed_at`,
        [user.businessId, input.marketingGoal, input.preferredCategories, input.budgetMin ?? null, input.budgetMax ?? null, input.preferredPlatforms, input.preferredEmirates, input.targetMarket ?? null],
      );
      if (first.onboarding_completed_at) {
        await enrolIfEligible(sql, 'business', user.businessId!);
        await track(sql, ctx.cfg.ANALYTICS_HASH_SECRET, 'onboarding_completed', user.id, { role: 'business' });
      }
    });
    return meDTO(ctx, user.id);
  });

  app.get('/business/profile', async (req) => {
    const user = requireRole(req, 'business');
    if (!user.businessId) throw notFound('Business profile');
    return businessProfileDTO(ctx, ctx.db.sql, user.businessId);
  });

  app.get('/businesses/:id', async (req) => {
    const user = requireUser(req);
    const { id } = idParam.parse(req.params);
    // Only active businesses are visible to others; the owner and deal counterparts always are.
    const visible = await ctx.db.sql.maybe(
      `SELECT 1 FROM business_profiles b WHERE b.id=$1 AND (b.status='active' OR b.owner_user_id=$2
         OR EXISTS (SELECT 1 FROM deals d WHERE d.business_id=b.id AND d.creator_id=$3))`,
      [id, user.id, user.creatorId],
    );
    if (!visible && !((user.role === 'admin' || user.role === 'support') && user.mfa)) throw notFound('Business profile');
    const dto = await businessProfileDTO(ctx, ctx.db.sql, id);
    // Public view: hide private contact details until a deal is funded (anti-leakage, spec §12.1).
    return { ...dto, businessEmail: null, businessPhone: null, preferences: null };
  });

  // ---------- Creator ----------
  app.put('/creator/profile', async (req) => {
    const user = requireRole(req, 'creator');
    const input = parse(creatorProfileSchema, req.body);
    await ctx.db.tx(async (sql) => {
      const cats = await categoryIdsForSlugs(sql, input.categorySlugs);
      if (cats.length !== input.categorySlugs.length) throw badRequest('Choose valid niches', { categorySlugs: 'Unknown category' });
      if (input.avatarUploadId) await assertOwnedUploads(sql, [input.avatarUploadId], user.id, ['avatar']);
      let creatorId = user.creatorId;
      if ((await getSetting(sql, 'compliance')).requireCreatorPhoto && !input.avatarUploadId) {
        const had = creatorId ? await sql.maybe<{ avatar_upload_id: string | null }>(`SELECT avatar_upload_id FROM creator_profiles WHERE id=$1`, [creatorId]) : null;
        if (!had?.avatar_upload_id) throw badRequest('Add a clear photo of yourself', { avatarUploadId: 'A profile photo is required' });
      }
      if (creatorId) {
        await sql.exec(
          `UPDATE creator_profiles SET display_name=$2, legal_name=$3, bio=$4, avatar_upload_id=COALESCE($5, avatar_upload_id), country_code=$6, emirate=$7, city=$8, languages=$9, available_for_work=$10, audience_groups=COALESCE($11, audience_groups) WHERE id=$1`,
          [creatorId, input.displayName, input.legalName ?? null, input.bio ?? null, input.avatarUploadId ?? null, input.countryCode, input.emirate, input.city, input.languages, input.availableForWork, input.audienceGroups ?? null],
        );
      } else {
        const c = await sql.one<{ id: string }>(
          `INSERT INTO creator_profiles (user_id, display_name, legal_name, bio, avatar_upload_id, country_code, emirate, city, languages, available_for_work, audience_groups)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
          [user.id, input.displayName, input.legalName ?? null, input.bio ?? null, input.avatarUploadId ?? null, input.countryCode, input.emirate, input.city, input.languages, input.availableForWork, input.audienceGroups ?? []],
        );
        creatorId = c.id;
      }
      await sql.exec(`DELETE FROM creator_category_links WHERE creator_id=$1`, [creatorId]);
      for (const [i, slug] of input.categorySlugs.entries()) {
        const cat = cats.find((c) => c.slug === slug)!;
        await sql.exec(`INSERT INTO creator_category_links (creator_id, category_id, is_primary) VALUES ($1,$2,$3)`, [creatorId, cat.id, i === 0]);
      }
    });
    return meDTO(ctx, user.id);
  });

  const creatorId = (req: Parameters<typeof requireRole>[0]) => {
    const user = requireRole(req, 'creator');
    if (!user.creatorId) throw conflict('PROFILE_REQUIRED', 'Complete your creator profile first');
    return { user, creatorId: user.creatorId };
  };

  app.get('/creator/profile', async (req) => {
    const { user, creatorId: id } = creatorId(req);
    return creatorProfile(ctx, ctx.db.sql, id, user, true);
  });

  app.put('/creator/social-accounts', async (req) => {
    const { user, creatorId: id } = creatorId(req);
    const input = parse(socialAccountSchema, req.body);
    await ctx.db.tx(async (sql) => {
      if (input.evidenceUploadId) await assertOwnedUploads(sql, [input.evidenceUploadId], user.id, ['metrics_evidence', 'verification_document']);
      const acct = await sql.one<{ id: string }>(
        `INSERT INTO social_accounts (creator_id, platform, handle, profile_url) VALUES ($1,$2,$3,$4)
         ON CONFLICT (creator_id, platform) DO UPDATE SET handle=EXCLUDED.handle, profile_url=EXCLUDED.profile_url RETURNING id`,
        [id, input.platform, input.handle, input.profileUrl],
      );
      // Self-entered values are always "creator_submitted" — only an admin can mark them verified.
      await sql.exec(
        `INSERT INTO social_metrics_snapshots (social_account_id, followers, avg_views, avg_likes, avg_comments, engagement_bps, uae_audience_bps, source, evidence_upload_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,'creator_submitted',$8)`,
        [acct.id, input.followers, input.avgViews ?? null, input.avgLikes ?? null, input.avgComments ?? null,
          engagementBps({ followers: input.followers, avgLikes: input.avgLikes, avgComments: input.avgComments }),
          input.uaeAudienceBps ?? null, input.evidenceUploadId ?? null],
      );
      await refreshCreatorSearch(sql, id);
    });
    return creatorProfile(ctx, ctx.db.sql, id, user, true);
  });

  app.delete('/creator/social-accounts/:id', async (req) => {
    const { user, creatorId: cid } = creatorId(req);
    const { id } = idParam.parse(req.params);
    await ctx.db.tx(async (sql) => {
      const n = await sql.exec(`DELETE FROM social_accounts WHERE id=$1 AND creator_id=$2`, [id, cid]);
      if (!n) throw notFound('Social account');
      await refreshCreatorSearch(sql, cid);
    });
    return creatorProfile(ctx, ctx.db.sql, cid, user, true);
  });

  app.post('/creator/portfolio', async (req) => {
    const { user, creatorId: cid } = creatorId(req);
    const input = parse(portfolioItemSchema, req.body);
    await ctx.db.tx(async (sql) => {
      const count = await sql.one<{ n: number }>(`SELECT count(*)::int AS n FROM creator_portfolio_items WHERE creator_id=$1 AND deleted_at IS NULL`, [cid]);
      if (count.n >= 10) throw conflict('PORTFOLIO_FULL', 'You can add up to 10 portfolio items. Remove one to add another.');
      await assertOwnedUploads(sql, [input.uploadId], user.id, ['portfolio']);
      await sql.exec(
        `INSERT INTO creator_portfolio_items (creator_id, upload_id, platform, format, caption, public_post_url, rights_confirmed_at, position) VALUES ($1,$2,$3,$4,$5,$6,now(),$7)`,
        [cid, input.uploadId, input.platform ?? null, input.format, input.caption ?? null, input.publicPostUrl ?? null, count.n],
      );
    });
    return creatorProfile(ctx, ctx.db.sql, cid, user, true);
  });

  app.put('/creator/portfolio/order', async (req) => {
    const { user, creatorId: cid } = creatorId(req);
    const { ids } = z.object({ ids: z.array(z.string().uuid()).max(10) }).parse(req.body);
    await ctx.db.tx(async (sql) => {
      for (const [i, id] of ids.entries()) {
        await sql.exec(`UPDATE creator_portfolio_items SET position=$3 WHERE id=$1 AND creator_id=$2`, [id, cid, i]);
      }
    });
    return creatorProfile(ctx, ctx.db.sql, cid, user, true);
  });

  app.delete('/creator/portfolio/:id', async (req) => {
    const { user, creatorId: cid } = creatorId(req);
    const { id } = idParam.parse(req.params);
    const n = await ctx.db.sql.exec(`UPDATE creator_portfolio_items SET deleted_at=now() WHERE id=$1 AND creator_id=$2 AND deleted_at IS NULL`, [id, cid]);
    if (!n) throw notFound('Portfolio item');
    return creatorProfile(ctx, ctx.db.sql, cid, user, true);
  });

  app.post('/creator/packages', async (req) => {
    const { user, creatorId: cid } = creatorId(req);
    const input = parse(packageSchema, req.body);
    await ctx.db.tx(async (sql) => {
      const pkg = await sql.one<{ id: string }>(
        `INSERT INTO creator_packages (creator_id, title, platform, deliverable_type, quantity, max_duration_seconds, delivery_mode, price, delivery_days, revisions_included, usage_rights, usage_rights_days, description)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id`,
        [cid, input.title, input.platform, input.deliverableType, input.quantity, input.maxDurationSeconds ?? null, input.deliveryMode, input.price, input.deliveryDays, input.revisionsIncluded, input.usageRights, input.usageRightsDays ?? null, input.description ?? null],
      );
      for (const a of input.addons) await sql.exec(`INSERT INTO package_addons (package_id, title, price) VALUES ($1,$2,$3)`, [pkg.id, a.title, a.price]);
      await refreshCreatorSearch(sql, cid);
    });
    return creatorProfile(ctx, ctx.db.sql, cid, user, true);
  });

  app.put('/creator/packages/:id', async (req) => {
    const { user, creatorId: cid } = creatorId(req);
    const { id } = idParam.parse(req.params);
    const input = parse(packageSchema, req.body);
    await ctx.db.tx(async (sql) => {
      // Packages are templates; agreed deals snapshot terms, so edits never change existing deals.
      const n = await sql.exec(
        `UPDATE creator_packages SET title=$3, platform=$4, deliverable_type=$5, quantity=$6, max_duration_seconds=$7, delivery_mode=$8, price=$9, delivery_days=$10, revisions_included=$11, usage_rights=$12, usage_rights_days=$13, description=$14
         WHERE id=$1 AND creator_id=$2 AND archived_at IS NULL`,
        [id, cid, input.title, input.platform, input.deliverableType, input.quantity, input.maxDurationSeconds ?? null, input.deliveryMode, input.price, input.deliveryDays, input.revisionsIncluded, input.usageRights, input.usageRightsDays ?? null, input.description ?? null],
      );
      if (!n) throw notFound('Package');
      await sql.exec(`DELETE FROM package_addons WHERE package_id=$1`, [id]);
      for (const a of input.addons) await sql.exec(`INSERT INTO package_addons (package_id, title, price) VALUES ($1,$2,$3)`, [id, a.title, a.price]);
      await refreshCreatorSearch(sql, cid);
    });
    return creatorProfile(ctx, ctx.db.sql, cid, user, true);
  });

  app.delete('/creator/packages/:id', async (req) => {
    const { user, creatorId: cid } = creatorId(req);
    const { id } = idParam.parse(req.params);
    await ctx.db.tx(async (sql) => {
      const n = await sql.exec(`UPDATE creator_packages SET archived_at=now() WHERE id=$1 AND creator_id=$2 AND archived_at IS NULL`, [id, cid]);
      if (!n) throw notFound('Package');
      await refreshCreatorSearch(sql, cid);
    });
    return creatorProfile(ctx, ctx.db.sql, cid, user, true);
  });

  app.post('/creator/permit', async (req) => {
    const { user, creatorId: cid } = creatorId(req);
    const input = parse(permitSubmissionSchema, req.body);
    if (input.hasPermit && (!input.permitNumber || !input.documentUploadId)) {
      throw badRequest('Add the permit number and a supporting document', {
        ...(input.permitNumber ? {} : { permitNumber: 'Required' }),
        ...(input.documentUploadId ? {} : { documentUploadId: 'Required' }),
      });
    }
    await ctx.db.tx(async (sql) => {
      if (input.documentUploadId) await assertOwnedUploads(sql, [input.documentUploadId], user.id, ['permit_document']);
      await sql.exec(`UPDATE permit_submissions SET status='superseded' WHERE creator_id=$1 AND status IN ('pending','needs_information')`, [cid]);
      await sql.exec(
        `INSERT INTO permit_submissions (creator_id, has_permit, permit_number, issuing_authority, expires_on, document_upload_id, status) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [cid, input.hasPermit, input.permitNumber ?? null, input.issuingAuthority ?? null, input.expiresOn ?? null, input.documentUploadId ?? null, input.hasPermit ? 'pending' : 'superseded'],
      );
      // Never "verified" from self-submission; only an admin decision can set that.
      await sql.exec(`UPDATE creator_profiles SET permit_status=$2 WHERE id=$1`, [cid, input.hasPermit ? 'pending' : 'not_submitted']);
    });
    return creatorProfile(ctx, ctx.db.sql, cid, user, true);
  });

  app.post('/creator/submit', async (req) => {
    const { user, creatorId: cid } = creatorId(req);
    await ctx.db.tx(async (sql) => {
      const c = await sql.one<{ profile_status: string }>(`SELECT profile_status FROM creator_profiles WHERE id=$1 FOR UPDATE`, [cid]);
      if (!['draft', 'needs_changes'].includes(c.profile_status)) throw conflict('ALREADY_SUBMITTED', 'Your profile has already been submitted');
      const checks = await sql.one<{ socials: number; packages: number; portfolio: number }>(
        `SELECT (SELECT count(*) FROM social_accounts WHERE creator_id=$1)::int AS socials,
                (SELECT count(*) FROM creator_packages WHERE creator_id=$1 AND archived_at IS NULL)::int AS packages,
                (SELECT count(*) FROM creator_portfolio_items WHERE creator_id=$1 AND deleted_at IS NULL)::int AS portfolio`,
        [cid],
      );
      const missing: Record<string, string> = {};
      const gate = await getSetting(sql, 'compliance');
      if (gate.requirePhoneVerification) {
        const u = await sql.one<{ phone_verified_at: Date | null }>(`SELECT phone_verified_at FROM users WHERE id=$1`, [user.id]);
        if (!u.phone_verified_at) missing.phone = 'Verify your mobile number';
      }
      if (gate.requireCreatorPhoto) {
        const a = await sql.one<{ avatar_upload_id: string | null }>(`SELECT avatar_upload_id FROM creator_profiles WHERE id=$1`, [cid]);
        if (!a.avatar_upload_id) missing.profilePhoto = 'Add a clear photo of yourself';
      }
      if (!checks.socials) missing.socialAccounts = 'Add at least one social platform';
      if (!checks.packages) missing.packages = 'Add at least one package';
      if (checks.portfolio < 3) missing.portfolio = 'Add at least 3 portfolio examples';
      if (Object.keys(missing).length) throw new AppError(400, 'PROFILE_INCOMPLETE', 'Your profile is not complete yet', missing);
      await sql.exec(`UPDATE creator_profiles SET profile_status='pending_review', submitted_at=now(), review_note=NULL WHERE id=$1`, [cid]);
      await audit(sql, { id: user.id, role: 'creator' }, 'creator.submitted_for_review', 'creator_profile', cid);
      await track(sql, ctx.cfg.ANALYTICS_HASH_SECRET, 'creator_profile_submitted', user.id, {});
    });
    return meDTO(ctx, user.id);
  });

  app.post('/creator/payout-onboarding', async (req) => {
    const user = requireRole(req, 'creator');
    return payoutOnboarding(ctx, user);
  });

  // ---------- Saved creators ----------
  app.put('/saved-creators/:id', async (req, reply) => {
    const user = requireRole(req, 'business');
    if (!user.businessId) throw forbidden();
    const { id } = idParam.parse(req.params);
    const exists = await ctx.db.sql.maybe(`SELECT 1 FROM creator_profiles WHERE id=$1 AND profile_status='active'`, [id]);
    if (!exists) throw notFound('Creator');
    await ctx.db.sql.exec(`INSERT INTO saved_creators (business_id, creator_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`, [user.businessId, id]);
    await track(ctx.db.sql, ctx.cfg.ANALYTICS_HASH_SECRET, 'creator_saved', user.id, {});
    return reply.status(204).send();
  });

  app.delete('/saved-creators/:id', async (req, reply) => {
    const user = requireRole(req, 'business');
    const { id } = idParam.parse(req.params);
    await ctx.db.sql.exec(`DELETE FROM saved_creators WHERE business_id=$1 AND creator_id=$2`, [user.businessId, id]);
    return reply.status(204).send();
  });

  // ---------- Account ----------
  app.put('/me/notification-preferences', async (req) => {
    const user = requireUser(req);
    const input = parse(notificationPrefsSchema, req.body);
    await ctx.db.sql.exec(
      `INSERT INTO notification_preferences (user_id, push, email) VALUES ($1,$2,$3)
       ON CONFLICT (user_id) DO UPDATE SET push=EXCLUDED.push, email=EXCLUDED.email, updated_at=now()`,
      [user.id, input.push, input.email],
    );
    await ctx.db.sql.exec(`UPDATE users SET marketing_consent=$2 WHERE id=$1`, [user.id, input.marketing]);
    // Choosing news again lifts an earlier opt-out. A bounce or a spam complaint stays on record.
    if (input.marketing) await ctx.db.sql.exec(`DELETE FROM email_suppressions WHERE email=lower($1) AND reason='unsubscribed'`, [user.email]);
    return { ...input };
  });

  app.get('/me/notification-preferences', async (req) => {
    const user = requireUser(req);
    const row = await ctx.db.sql.maybe<{ push: Record<string, boolean>; email: Record<string, boolean> }>(`SELECT push, email FROM notification_preferences WHERE user_id=$1`, [user.id]);
    const u = await ctx.db.sql.one<{ marketing_consent: boolean }>(`SELECT marketing_consent FROM users WHERE id=$1`, [user.id]);
    return { push: row?.push ?? {}, email: row?.email ?? {}, marketing: u.marketing_consent };
  });

  /** Opened from the link in a marketing email. No sign-in; the link is signed. */
  app.get('/unsubscribe', async (req, reply) => {
    const q = z.object({ u: z.string().uuid(), t: z.string().min(32).max(128) }).safeParse(req.query);
    if (!q.success || !checkUnsubscribeToken(ctx, q.data.u, q.data.t)) return reply.status(400).type('text/plain').send('This link is not valid.');
    await unsubscribeUser(ctx, q.data.u);
    return reply.type('text/plain').send('You are unsubscribed from product news. You will still get messages about your account and deals.');
  });

  app.delete('/me/push-tokens', async (req, reply) => {
    const user = requireUser(req);
    const input = parse(pushTokenSchema.pick({ token: true }), req.body);
    await ctx.db.sql.exec(`DELETE FROM push_tokens WHERE user_id=$1 AND token=$2`, [user.id, input.token]);
    return reply.status(204).send();
  });

  app.post('/me/push-tokens', async (req, reply) => {
    const user = requireUser(req);
    const input = parse(pushTokenSchema, req.body);
    await ctx.db.sql.exec(
      `INSERT INTO push_tokens (user_id, token, platform) VALUES ($1,$2,$3) ON CONFLICT (token) DO UPDATE SET user_id=EXCLUDED.user_id`,
      [user.id, input.token, input.platform],
    );
    return reply.status(204).send();
  });

  app.post('/me/deletion-request', async (req) => {
    const user = requireUser(req);
    await ctx.db.tx(async (sql) => {
      await sql.exec(`UPDATE users SET deletion_requested_at=COALESCE(deletion_requested_at, now()) WHERE id=$1`, [user.id]);
      await sql.exec(
        `INSERT INTO support_tickets (requester_user_id, subject, category, status) VALUES ($1,'Account deletion request','account','open')`,
        [user.id],
      );
      await audit(sql, { id: user.id, role: user.role, ip: req.ip }, 'user.deletion_requested', 'user', user.id);
    });
    return {
      message:
        'We received your deletion request. Our team will confirm within the retention rules agreed with legal counsel. Financial records are kept as required by law.',
    };
  });

  app.post('/me/data-export', { config: { rateLimit: { max: 3, timeWindow: '1 hour' } } }, async (req) => {
    const user = requireUser(req);
    const input = parse(z.object({ password: z.string().max(200).optional() }).strict(), req.body);
    return exportAccountData(ctx, user, req.ip, input);
  });

  app.post('/me/delete-account', { config: { rateLimit: { max: ctx.cfg.AUTH_RATE_LIMIT_MAX, timeWindow: '1 minute' } } }, async (req, reply) => {
    const user = requireUser(req);
    const input = parse(z.object({ password: z.string().max(200).optional(), confirm: z.string().max(20) }).strict(), req.body);
    await deleteAccount(ctx, user, req.ip, input);
    return reply.status(204).send();
  });

  app.post('/blocks/:id', async (req, reply) => {
    const user = requireUser(req);
    const { id } = idParam.parse(req.params);
    if (id === user.id) throw badRequest('You cannot block yourself');
    await ctx.db.sql.exec(`INSERT INTO user_blocks (blocker_user_id, blocked_user_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`, [user.id, id]);
    return reply.status(204).send();
  });
}
