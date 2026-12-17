import type { FastifyInstance } from 'fastify';
import { handleDiditWebhook } from '../services/legal';
import { handleProviderWebhook } from '../services/payments';

export async function webhookRoutes(app: FastifyInstance) {
  const ctx = app.ctx;
  // Raw body is required for signature verification; scope the parser to this plugin.
  await app.register(async (hooks) => {
    hooks.removeAllContentTypeParsers();
    hooks.addContentTypeParser('*', { parseAs: 'buffer' }, (_req, body, done) => done(null, body));
    hooks.post('/webhooks/payments/:provider', { config: { rateLimit: false } }, async (req, reply) => {
      const { provider } = req.params as { provider: string };
      if (provider !== ctx.payments.name) return reply.status(404).send({ error: { code: 'NOT_FOUND', message: 'Unknown provider' } });
      const result = await handleProviderWebhook(ctx, req.body as Buffer, req.headers);
      return reply.status(200).send({ received: true, ...result });
    });
    hooks.post('/webhooks/didit', { config: { rateLimit: false } }, async (req, reply) => {
      const h = req.headers;
      const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
      const result = await handleDiditWebhook(ctx, (req.body as Buffer).toString('utf8'), { signature: one(h['x-signature']), timestamp: one(h['x-timestamp']) });
      return reply.status(200).send({ received: true, result });
    });
  });
}
