import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { matchRequestSchema } from '@cm/shared';
import { conflict } from '../lib/errors';
import { expressInterest, interestedCreators, matchCreators, recentMatchRequests, recommendedBusinesses } from '../services/matching';
import { parse, requireRole } from '../server';

export async function matchRoutes(app: FastifyInstance) {
  const ctx = app.ctx;

  /** Match assistant: a brief, a budget and a target market in; the ten best-fitting creators out, with reasons. */
  app.post('/match/creators', { config: { rateLimit: { max: 20 * ctx.cfg.ROUTE_RATE_LIMIT_SCALE, timeWindow: '1 minute' } } }, async (req) => {
    const user = requireRole(req, 'business');
    if (!user.businessId) throw conflict('PROFILE_REQUIRED', 'Complete your business details first');
    return matchCreators(ctx, user, parse(matchRequestSchema, req.body));
  });

  /** The business's last few briefs, newest first. */
  app.get('/match/requests', async (req) => {
    const user = requireRole(req, 'business');
    return { items: user.businessId ? await recentMatchRequests(ctx, user.businessId) : [] };
  });

  /** Creators who told this business they are interested. */
  app.get('/match/interested', async (req) => {
    const user = requireRole(req, 'business');
    return { items: user.businessId ? await interestedCreators(ctx, user.businessId) : [] };
  });

  /** "Recommended for you": businesses that fit what the creator posts. */
  app.get('/match/businesses', async (req) => {
    const user = requireRole(req, 'creator');
    return { items: user.creatorId ? await recommendedBusinesses(ctx, user.creatorId) : [] };
  });

  app.post('/match/businesses/:id/interest', async (req) => {
    const user = requireRole(req, 'creator');
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    return expressInterest(ctx, user, id);
  });
}
