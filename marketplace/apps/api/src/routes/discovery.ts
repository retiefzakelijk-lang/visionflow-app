import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  LEGAL_DOCUMENTS,
  TERMS_VERSION,
  UAE_EMIRATES,
  creatorSearchSchema,
  renderLegalDocument,
  type LegalDocKind,
  type LegalDocumentsDTO,
  type PublicConfigDTO,
} from '@cm/shared';
import { track } from '../lib/analytics';
import { paymentMode } from '../services/payments';
import { creatorProfile, listCategories, searchCreators } from '../services/profiles';
import { publicBanner, sideEligibility } from '../services/promotions';
import { getFeatureFlags, getFeeSettings, getSetting } from '../services/settings';
import { parse, requireRole, requireUser } from '../server';

export async function discoveryRoutes(app: FastifyInstance) {
  const ctx = app.ctx;

  app.get('/health', async () => {
    await ctx.db.sql.one('SELECT 1 AS ok');
    return { ok: true, paymentMode: paymentMode(ctx) };
  });

  /** Public, non-sensitive configuration for the apps (brand, categories, fee mode, promotions). */
  app.get('/config', async (): Promise<PublicConfigDTO> => {
    const sql = ctx.db.sql;
    const [brand, legal, fees, flags, categories, business, creator] = await Promise.all([
      getSetting(sql, 'brand'),
      getSetting(sql, 'legal'),
      getFeeSettings(sql),
      getFeatureFlags(sql),
      listCategories(sql),
      publicBanner(sql, 'business'),
      publicBanner(sql, 'creator'),
    ]);
    return {
      brand,
      paymentMode: paymentMode(ctx),
      feeMode: fees.mode,
      commissionBps: fees.mode === 'platform_absorbs_fee' ? 0 : fees.commissionBps,
      categories,
      emirates: [...UAE_EMIRATES],
      legal: { termsUrl: legal.termsUrl, privacyUrl: legal.privacyUrl, refundPolicyUrl: legal.refundPolicyUrl },
      promotion: { business, creator },
      featureFlags: flags,
    };
  });

  /**
   * The legal documents the apps show and ask people to accept. Company details come from settings;
   * `reviewedByLawyer` stays false until the owner confirms a UAE lawyer reviewed the texts.
   */
  app.get('/legal-documents', async (): Promise<LegalDocumentsDTO> => {
    const legal = await getSetting(ctx.db.sql, 'legal');
    const values = { company: legal.companyName, address: legal.companyAddress, law: legal.governingLaw, courts: legal.disputeCourts };
    return {
      version: TERMS_VERSION,
      reviewedByLawyer: !!legal.reviewedByLawyer,
      documents: (Object.keys(LEGAL_DOCUMENTS) as LegalDocKind[]).map((k) => renderLegalDocument(k, values)),
    };
  });

  /** The current account's promotion status (only show "no commission" copy when eligible). */
  app.get('/me/promotion', async (req) => {
    const user = requireUser(req);
    const side = user.role === 'business' ? 'business' : user.role === 'creator' ? 'creator' : null;
    const participant = side === 'business' ? user.businessId : user.creatorId;
    if (!side || !participant) return { eligible: false, enrolled: false, promotion: null, dealsRemaining: 0 };
    const s = await sideEligibility(ctx.db.sql, side, participant, null);
    return { eligible: s.eligible, enrolled: s.enrolled, promotion: s.promotion, dealsRemaining: s.dealsRemaining };
  });

  app.get('/creators', { config: { rateLimit: { max: 120 * ctx.cfg.ROUTE_RATE_LIMIT_SCALE, timeWindow: '1 minute' } } }, async (req) => {
    const user = requireRole(req, 'business', 'admin', 'support');
    const q = parse(creatorSearchSchema, req.query);
    const result = await searchCreators(ctx, user, q);
    if (q.cursor === 0) {
      await track(ctx.db.sql, ctx.cfg.ANALYTICS_HASH_SECRET, 'creator_search', user.id, {
        hasQuery: !!q.q, category: q.category ?? null, results: result.total,
      });
    }
    return result;
  });

  app.get('/creators/:id', async (req) => {
    const user = requireUser(req);
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const dto = await creatorProfile(ctx, ctx.db.sql, id, user);
    if (user.role === 'business') await track(ctx.db.sql, ctx.cfg.ANALYTICS_HASH_SECRET, 'creator_profile_viewed', user.id, {});
    return dto;
  });

  app.get('/saved-creators', async (req) => {
    const user = requireRole(req, 'business');
    const ids = await ctx.db.sql.many<{ creator_id: string }>(`SELECT creator_id FROM saved_creators WHERE business_id=$1 ORDER BY created_at DESC`, [user.businessId]);
    const items = [];
    for (const { creator_id } of ids) {
      try {
        items.push(await creatorProfile(ctx, ctx.db.sql, creator_id, user));
      } catch {
        /* creator no longer active */
      }
    }
    return { items, nextCursor: null };
  });
}
