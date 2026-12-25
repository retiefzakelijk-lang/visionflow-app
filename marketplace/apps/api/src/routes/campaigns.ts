import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { applicationSchema, campaignSchema, campaignSearchSchema, type ApplicationDTO, type CampaignDTO } from '@cm/shared';
import type { AppContext } from '../context';
import type { Sql } from '../db';
import { AppError, badRequest, conflict, forbidden, notFound } from '../lib/errors';
import { initials, iso } from '../lib/format';
import { buildDealDetail } from '../services/deals';
import { notify } from '../services/notifications';
import { assertCanTransact, createDealFromApplication } from '../services/offers';
import { categoryIdsForSlugs } from '../services/profiles';
import { getFeatureFlags } from '../services/settings';
import { fileUrl } from '../services/uploads';
import { parse, requireRole, requireUser } from '../server';

type CampaignRow = {
  id: string; business_id: string; title: string; goal: string; description: string; platforms: string[]; compensation_type: CampaignDTO['compensationType'];
  budget_min: number | null; budget_max: number | null; emirate: string | null; location_details: string | null; usage_rights: string; application_deadline: string;
  content_deadline_days: number; min_followers: number | null; requires_permit: boolean; status: CampaignDTO['status']; is_demo: boolean; created_at: Date;
  business_name: string; logo_upload_id: string | null; business_verified: boolean; cat_slug: string | null; cat_name: string | null;
  deliverable_type: string; quantity: number; delivery_mode: string; app_count?: number; my_app_id?: string | null; my_app_status?: string | null;
};

const SELECT = `SELECT c.*, b.business_name, b.logo_upload_id, (b.verification_status='verified') AS business_verified, cat.slug AS cat_slug, cat.name AS cat_name,
  cd.deliverable_type, cd.quantity, cd.delivery_mode
  FROM campaigns c JOIN business_profiles b ON b.id=c.business_id LEFT JOIN categories cat ON cat.id=c.category_id
  JOIN campaign_deliverables cd ON cd.campaign_id=c.id`;

function toDTO(ctx: AppContext, r: CampaignRow): CampaignDTO {
  return {
    id: r.id,
    business: { id: r.business_id, name: r.business_name, avatarUrl: fileUrl(ctx, r.logo_upload_id), initials: initials(r.business_name), verified: r.business_verified && !r.is_demo },
    title: r.title,
    goal: r.goal,
    description: r.description,
    category: r.cat_slug ? { slug: r.cat_slug, name: r.cat_name! } : null,
    platforms: r.platforms as CampaignDTO['platforms'],
    deliverableType: r.deliverable_type as CampaignDTO['deliverableType'],
    quantity: r.quantity,
    deliveryMode: r.delivery_mode as CampaignDTO['deliveryMode'],
    compensationType: r.compensation_type,
    budgetMin: r.budget_min,
    budgetMax: r.budget_max,
    emirate: r.emirate,
    locationDetails: r.location_details,
    usageRights: r.usage_rights,
    applicationDeadline: r.application_deadline,
    contentDeadlineDays: r.content_deadline_days,
    minFollowers: r.min_followers,
    requiresPermit: r.requires_permit,
    status: r.status,
    applicationCount: r.app_count,
    myApplication: r.my_app_id ? { id: r.my_app_id, status: r.my_app_status as never } : r.my_app_id === null ? null : undefined,
    isDemo: r.is_demo,
    createdAt: iso(r.created_at)!,
  };
}

async function upsertCampaign(sql: Sql, businessId: string, input: z.infer<typeof campaignSchema>, id?: string) {
  const [cat] = await categoryIdsForSlugs(sql, [input.categorySlug]);
  if (!cat) throw badRequest('Choose a category', { categorySlug: 'Unknown category' });
  if (input.budgetMin && input.budgetMax && input.budgetMin > input.budgetMax) throw badRequest('Minimum budget is above maximum', { budgetMin: 'Check the range' });
  const vals = [businessId, input.title, input.goal, input.description, cat.id, input.platforms, input.compensationType, input.budgetMin ?? null, input.budgetMax ?? null,
    input.emirate ?? null, input.locationDetails ?? null, input.usageRights, input.applicationDeadline, input.contentDeadlineDays, input.minFollowers ?? null, input.requiresPermit];
  let campaignId = id;
  if (id) {
    const n = await sql.exec(
      `UPDATE campaigns SET title=$2, goal=$3, description=$4, category_id=$5, platforms=$6, compensation_type=$7, budget_min=$8, budget_max=$9, emirate=$10,
         location_details=$11, usage_rights=$12, application_deadline=$13, content_deadline_days=$14, min_followers=$15, requires_permit=$16 WHERE id=$17 AND business_id=$1 AND status <> 'closed'`,
      [...vals, id],
    );
    if (!n) throw notFound('Campaign');
    await sql.exec(`DELETE FROM campaign_deliverables WHERE campaign_id=$1`, [id]);
  } else {
    campaignId = (await sql.one<{ id: string }>(
      `INSERT INTO campaigns (business_id, title, goal, description, category_id, platforms, compensation_type, budget_min, budget_max, emirate, location_details, usage_rights, application_deadline, content_deadline_days, min_followers, requires_permit)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) RETURNING id`,
      vals,
    )).id;
  }
  await sql.exec(`INSERT INTO campaign_deliverables (campaign_id, deliverable_type, quantity, delivery_mode) VALUES ($1,$2,$3,$4)`, [campaignId, input.deliverableType, input.quantity, input.deliveryMode]);
  return campaignId!;
}

export async function campaignRoutes(app: FastifyInstance) {
  const ctx = app.ctx;
  const idParam = z.object({ id: z.string().uuid() });

  const assertEnabled = async () => {
    const flags = await getFeatureFlags(ctx.db.sql);
    if (flags.campaign_briefs === false) throw new AppError(404, 'FEATURE_DISABLED', 'Campaign briefs are not available');
  };

  // ----- Business -----
  app.post('/campaigns', { config: { rateLimit: { max: 20 * ctx.cfg.ROUTE_RATE_LIMIT_SCALE, timeWindow: '1 minute' } } }, async (req, reply) => {
    await assertEnabled();
    const user = requireRole(req, 'business');
    assertCanTransact(user);
    const input = parse(campaignSchema, req.body);
    const id = await ctx.db.tx((sql) => upsertCampaign(sql, user.businessId!, input));
    const [row] = await ctx.db.sql.many<CampaignRow>(`${SELECT} WHERE c.id=$1`, [id]);
    return reply.status(201).send(toDTO(ctx, row!));
  });

  app.put('/campaigns/:id', async (req) => {
    const user = requireRole(req, 'business');
    const { id } = idParam.parse(req.params);
    await ctx.db.tx((sql) => upsertCampaign(sql, user.businessId!, parse(campaignSchema, req.body), id));
    const [row] = await ctx.db.sql.many<CampaignRow>(`${SELECT} WHERE c.id=$1`, [id]);
    return toDTO(ctx, row!);
  });

  app.post('/campaigns/:id/publish', async (req) => {
    const user = requireRole(req, 'business');
    assertCanTransact(user);
    const { id } = idParam.parse(req.params);
    const n = await ctx.db.sql.exec(`UPDATE campaigns SET status='published', published_at=now() WHERE id=$1 AND business_id=$2 AND status='draft'`, [id, user.businessId]);
    if (!n) throw conflict('NOT_DRAFT', 'Only draft campaigns can be published');
    const [row] = await ctx.db.sql.many<CampaignRow>(`${SELECT} WHERE c.id=$1`, [id]);
    return toDTO(ctx, row!);
  });

  app.post('/campaigns/:id/close', async (req) => {
    const user = requireRole(req, 'business');
    const { id } = idParam.parse(req.params);
    const n = await ctx.db.sql.exec(`UPDATE campaigns SET status='closed' WHERE id=$1 AND business_id=$2 AND status<>'closed'`, [id, user.businessId]);
    if (!n) throw notFound('Campaign');
    return { ok: true };
  });

  app.get('/my/campaigns', async (req) => {
    const user = requireRole(req, 'business');
    const rows = await ctx.db.sql.many<CampaignRow>(
      `${SELECT.replace('SELECT c.*', 'SELECT c.*, (SELECT count(*)::int FROM campaign_applications a WHERE a.campaign_id=c.id AND a.status<>\'withdrawn\') AS app_count')} WHERE c.business_id=$1 ORDER BY c.created_at DESC`,
      [user.businessId],
    );
    return { items: rows.map((r) => toDTO(ctx, r)), nextCursor: null };
  });

  app.get('/campaigns/:id/applications', async (req) => {
    const user = requireRole(req, 'business');
    const { id } = idParam.parse(req.params);
    const owns = await ctx.db.sql.maybe(`SELECT 1 FROM campaigns WHERE id=$1 AND business_id=$2`, [id, user.businessId]);
    if (!owns) throw notFound('Campaign');
    const rows = await ctx.db.sql.many<{ id: string; campaign_id: string; title: string; creator_id: string; display_name: string; avatar_upload_id: string | null; verified: boolean; pitch: string; proposed_price: number; availability: string | null; status: ApplicationDTO['status']; deal_id: string | null; created_at: Date }>(
      `SELECT a.*, c.title, cp.display_name, cp.avatar_upload_id, (cp.profile_verified_at IS NOT NULL AND NOT cp.is_demo) AS verified
         FROM campaign_applications a JOIN campaigns c ON c.id=a.campaign_id JOIN creator_profiles cp ON cp.id=a.creator_id
        WHERE a.campaign_id=$1 AND a.status<>'withdrawn' ORDER BY a.created_at DESC`,
      [id],
    );
    return {
      items: rows.map<ApplicationDTO>((r) => ({
        id: r.id, campaignId: r.campaign_id, campaignTitle: r.title,
        creator: { id: r.creator_id, name: r.display_name, avatarUrl: fileUrl(ctx, r.avatar_upload_id), initials: initials(r.display_name), verified: r.verified },
        pitch: r.pitch, proposedPrice: r.proposed_price, availability: r.availability, status: r.status, dealId: r.deal_id, createdAt: iso(r.created_at)!,
      })),
    };
  });

  app.post('/applications/:id/accept', { config: { rateLimit: { max: 30 * app.ctx.cfg.ROUTE_RATE_LIMIT_SCALE, timeWindow: '1 minute' } } }, async (req) => {
    const user = requireRole(req, 'business');
    assertCanTransact(user);
    const { id } = idParam.parse(req.params);
    const deal = await ctx.db.tx((sql) => createDealFromApplication(ctx, sql, user, id));
    return buildDealDetail(ctx, ctx.db.sql, deal.id, user);
  });

  app.post('/applications/:id/reject', async (req) => {
    const user = requireRole(req, 'business');
    const { id } = idParam.parse(req.params);
    const n = await ctx.db.sql.exec(
      `UPDATE campaign_applications a SET status='rejected' FROM campaigns c WHERE a.id=$1 AND c.id=a.campaign_id AND c.business_id=$2 AND a.status IN ('submitted','shortlisted')`,
      [id, user.businessId],
    );
    if (!n) throw notFound('Application');
    return { ok: true };
  });

  // ----- Creator -----
  app.get('/campaigns', async (req) => {
    await assertEnabled();
    const user = requireRole(req, 'creator', 'business', 'admin', 'support');
    const q = parse(campaignSearchSchema, req.query);
    const where = [`c.status='published'`, `c.application_deadline >= current_date`];
    const params: unknown[] = [];
    const p = (v: unknown) => (params.push(v), `$${params.length}`);
    if (q.q) {
      const t = p(`%${q.q.toLowerCase()}%`);
      where.push(`(lower(c.title) LIKE ${t} OR lower(c.description) LIKE ${t} OR lower(b.business_name) LIKE ${t})`);
    }
    if (q.category) where.push(`cat.slug = ${p(q.category)}`);
    if (q.platform) where.push(`${p(q.platform)} = ANY(c.platforms)`);
    if (q.emirate) where.push(`(c.emirate IS NULL OR c.emirate = ${p(q.emirate)})`);
    if (q.minBudget != null) where.push(`COALESCE(c.budget_max, c.budget_min, 0) >= ${p(q.minBudget)}`);
    if (q.deliverableType) where.push(`cd.deliverable_type = ${p(q.deliverableType)}`);
    // Hide campaigns the creator is ineligible for (spec §8.1).
    let select = SELECT;
    if (user.role === 'creator' && user.creatorId) {
      const c = await ctx.db.sql.one<{ search_followers: number | null; permit_status: string }>(`SELECT search_followers, permit_status FROM creator_profiles WHERE id=$1`, [user.creatorId]);
      where.push(`(c.min_followers IS NULL OR c.min_followers <= ${p(c.search_followers ?? 0)})`);
      if (c.permit_status !== 'verified') where.push(`NOT c.requires_permit`);
      select = SELECT.replace('SELECT c.*', `SELECT c.*, ma.id AS my_app_id, ma.status AS my_app_status`).replace(
        'JOIN campaign_deliverables cd',
        `LEFT JOIN campaign_applications ma ON ma.campaign_id=c.id AND ma.creator_id=${p(user.creatorId)} JOIN campaign_deliverables cd`,
      );
    }
    const rows = await ctx.db.sql.many<CampaignRow>(`${select} WHERE ${where.join(' AND ')} ORDER BY c.is_demo, c.published_at DESC NULLS LAST LIMIT ${q.limit + 1} OFFSET ${q.cursor}`, params);
    return { items: rows.slice(0, q.limit).map((r) => toDTO(ctx, { ...r, my_app_id: r.my_app_id ?? (user.role === 'creator' ? null : undefined) })), nextCursor: rows.length > q.limit ? q.cursor + q.limit : null };
  });

  app.get('/campaigns/:id', async (req) => {
    const user = requireUser(req);
    const { id } = idParam.parse(req.params);
    const [row] = await ctx.db.sql.many<CampaignRow>(`${SELECT} WHERE c.id=$1`, [id]);
    if (!row || (row.status !== 'published' && row.business_id !== user.businessId && user.role !== 'admin')) throw notFound('Campaign');
    let mine: { id: string; status: string } | null = null;
    if (user.creatorId) mine = await ctx.db.sql.maybe(`SELECT id, status FROM campaign_applications WHERE campaign_id=$1 AND creator_id=$2`, [id, user.creatorId]);
    return toDTO(ctx, { ...row, my_app_id: mine?.id ?? null, my_app_status: mine?.status ?? null });
  });

  app.post('/campaigns/:id/applications', { config: { rateLimit: { max: 30 * ctx.cfg.ROUTE_RATE_LIMIT_SCALE, timeWindow: '1 minute' } } }, async (req, reply) => {
    const user = requireRole(req, 'creator');
    assertCanTransact(user);
    const { id } = idParam.parse(req.params);
    const input = parse(applicationSchema, req.body);
    const result = await ctx.db.tx(async (sql) => {
      const creator = await sql.one<{ profile_status: string; search_followers: number | null; permit_status: string; display_name: string }>(
        `SELECT profile_status, search_followers, permit_status, display_name FROM creator_profiles WHERE id=$1`,
        [user.creatorId],
      );
      if (creator.profile_status !== 'active') throw forbidden('Your profile must be approved before you can apply');
      const c = await sql.maybe<{ status: string; application_deadline: string; min_followers: number | null; requires_permit: boolean; business_id: string; title: string }>(`SELECT * FROM campaigns WHERE id=$1`, [id]);
      if (!c || c.status !== 'published') throw notFound('Campaign');
      if (c.application_deadline < new Date().toISOString().slice(0, 10)) throw conflict('DEADLINE_PASSED', 'Applications for this campaign have closed');
      if (c.min_followers && (creator.search_followers ?? 0) < c.min_followers) throw forbidden('You do not meet the follower requirement for this campaign');
      if (c.requires_permit && creator.permit_status !== 'verified') throw forbidden('This campaign requires a verified advertiser permit');
      if (input.packageId) {
        const pkg = await sql.maybe(`SELECT 1 FROM creator_packages WHERE id=$1 AND creator_id=$2 AND archived_at IS NULL`, [input.packageId, user.creatorId]);
        if (!pkg) throw badRequest('Choose one of your packages', { packageId: 'Not found' });
      }
      const app2 = await sql.maybe<{ id: string }>(
        `INSERT INTO campaign_applications (campaign_id, creator_id, pitch, package_id, proposed_price, availability, portfolio_item_ids) VALUES ($1,$2,$3,$4,$5,$6,$7)
         ON CONFLICT (campaign_id, creator_id) DO NOTHING RETURNING id`,
        [id, user.creatorId, input.pitch, input.packageId ?? null, input.proposedPrice, input.availability ?? null, input.portfolioItemIds],
      );
      if (!app2) throw conflict('ALREADY_APPLIED', 'You have already applied to this campaign');
      const owner = await sql.one<{ owner_user_id: string }>(`SELECT owner_user_id FROM business_profiles WHERE id=$1`, [c.business_id]);
      await notify(ctx, sql, owner.owner_user_id, 'application_received', { counterpart: creator.display_name, campaign: c.title });
      return app2;
    });
    return reply.status(201).send({ id: result.id, status: 'submitted' });
  });

  app.post('/applications/:id/withdraw', async (req) => {
    const user = requireRole(req, 'creator');
    const { id } = idParam.parse(req.params);
    const n = await ctx.db.sql.exec(`UPDATE campaign_applications SET status='withdrawn' WHERE id=$1 AND creator_id=$2 AND status IN ('submitted','shortlisted')`, [id, user.creatorId]);
    if (!n) throw notFound('Application');
    return { ok: true };
  });

  app.get('/my/applications', async (req) => {
    const user = requireRole(req, 'creator');
    const rows = await ctx.db.sql.many<{ id: string; campaign_id: string; title: string; business_id: string; business_name: string; logo_upload_id: string | null; pitch: string; proposed_price: number; availability: string | null; status: ApplicationDTO['status']; deal_id: string | null; created_at: Date }>(
      `SELECT a.*, c.title, b.id AS business_id, b.business_name, b.logo_upload_id FROM campaign_applications a JOIN campaigns c ON c.id=a.campaign_id JOIN business_profiles b ON b.id=c.business_id
        WHERE a.creator_id=$1 ORDER BY a.created_at DESC`,
      [user.creatorId],
    );
    return {
      items: rows.map((r) => ({
        id: r.id, campaignId: r.campaign_id, campaignTitle: r.title,
        creator: { id: r.business_id, name: r.business_name, avatarUrl: fileUrl(ctx, r.logo_upload_id), initials: initials(r.business_name), verified: false },
        pitch: r.pitch, proposedPrice: r.proposed_price, availability: r.availability, status: r.status, dealId: r.deal_id, createdAt: iso(r.created_at)!,
      })),
    };
  });
}
