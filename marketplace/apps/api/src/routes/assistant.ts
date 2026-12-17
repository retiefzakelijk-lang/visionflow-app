import type { FastifyInstance } from 'fastify';
import { assistantMessageSchema } from '@cm/shared';
import { ask, clearConversation, conversation } from '../services/assistant';
import { parse, requireRole } from '../server';

/** Help assistant chat. It answers questions; it has no way to change deals, money or accounts. */
export async function assistantRoutes(app: FastifyInstance) {
  const ctx = app.ctx;

  app.get('/assistant/messages', async (req) => conversation(ctx, requireRole(req, 'business', 'creator')));

  app.post('/assistant/messages', { config: { rateLimit: { max: 15 * ctx.cfg.ROUTE_RATE_LIMIT_SCALE, timeWindow: '1 minute' } } }, async (req) => {
    const user = requireRole(req, 'business', 'creator');
    return ask(ctx, user, parse(assistantMessageSchema, req.body).message);
  });

  app.delete('/assistant/messages', async (req, reply) => {
    await clearConversation(ctx, requireRole(req, 'business', 'creator'));
    return reply.status(204).send();
  });
}
