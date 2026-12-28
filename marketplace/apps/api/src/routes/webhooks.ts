import type { FastifyInstance } from 'fastify';
import { handleDiditWebhook } from '../services/legal';
import { handleProviderWebhook } from '../services/payments';
import { handleEmailWebhook } from '../services/email-events';
import { checkUnsubscribeToken, unsubscribeUser } from '../services/engagement';
import { z } from 'zod';

export async function webhookRoutes(app: FastifyInstance) {
  const ctx = app.ctx;
  // Webhook routes are public (signature only). A body cap and a per-IP limit stop cheap floods and big bodies
  // that would make us compute an HMAC over a megabyte (OWASP Webhook Security Cheat Sheet).
  const hookOpts = { bodyLimit: ctx.cfg.WEBHOOK_BODY_LIMIT_BYTES, config: { rateLimit: { max: ctx.cfg.WEBHOOK_RATE_LIMIT_MAX, timeWindow: '1 minute' } } };
  // Raw body is required for signature verification; scope the parser to this plugin.
  await app.register(async (hooks) => {
    hooks.removeAllContentTypeParsers();
    hooks.addContentTypeParser('*', { parseAs: 'buffer' }, (_req, body, done) => done(null, body));
    hooks.post('/webhooks/payments/:provider', hookOpts, async (req, reply) => {
      const { provider } = req.params as { provider: string };
      if (provider !== ctx.payments.name) return reply.status(404).send({ error: { code: 'NOT_FOUND', message: 'Unknown provider' } });
      const result = await handleProviderWebhook(ctx, req.body as Buffer, req.headers);
      return reply.status(200).send({ received: true, ...result });
    });
    hooks.post('/webhooks/didit', hookOpts, async (req, reply) => {
      const h = req.headers;
      const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
      const result = await handleDiditWebhook(ctx, (req.body as Buffer).toString('utf8'), { signature: one(h['x-signature']), signatureV2: one(h['x-signature-v2']), timestamp: one(h['x-timestamp']) });
      return reply.status(200).send({ received: true, result });
    });
    /** Delivery reports from the email provider (bounces, spam complaints). Signed; unsigned or stale messages get 401. */
    hooks.post('/webhooks/email', hookOpts, async (req, reply) => {
      if (!ctx.cfg.RESEND_WEBHOOK_SECRET) return reply.status(404).send({ error: { code: 'NOT_FOUND', message: 'Not found' } });
      const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
      const h = req.headers;
      const result = await handleEmailWebhook(ctx, (req.body as Buffer).toString('utf8'), { id: one(h['svix-id']), timestamp: one(h['svix-timestamp']), signature: one(h['svix-signature']) });
      if (result === 'invalid') return reply.status(401).send({ error: { code: 'INVALID_SIGNATURE', message: 'Invalid signature' } });
      return reply.status(200).send({ received: true, result });
    });
    /**
     * One-click unsubscribe (RFC 8058): Gmail and Yahoo post here from their own unsubscribe button. The
     * link carries a signed token, so no sign-in is needed. The posted body is not needed.
     */
    hooks.post('/unsubscribe', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (req, reply) => {
      const q = z.object({ u: z.string().uuid(), t: z.string().min(32).max(128) }).safeParse(req.query);
      if (!q.success || !checkUnsubscribeToken(ctx, q.data.u, q.data.t)) return reply.status(400).send({ error: { code: 'INVALID_LINK', message: 'This link is not valid.' } });
      await unsubscribeUser(ctx, q.data.u);
      return reply.status(200).send({ unsubscribed: true });
    });
  });
}
