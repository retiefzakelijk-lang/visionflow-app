import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { supportReplySchema, supportTicketSchema, type HelpArticleDTO, type NotificationDTO, type SupportTicketDTO } from '@cm/shared';
import { reportError } from '../lib/error-report';
import { notFound } from '../lib/errors';
import { iso } from '../lib/format';
import { loadDealForUser } from '../services/deals';
import { parse, requireUser } from '../server';

export async function supportRoutes(app: FastifyInstance) {
  const ctx = app.ctx;
  const idParam = z.object({ id: z.string().uuid() });

  // Crash reports from the app. Anonymous on purpose (a crash can happen before sign in), tiny, rate limited and scrubbed.
  app.post('/client-errors', { bodyLimit: 8 * 1024, config: { rateLimit: { max: ctx.cfg.AUTH_RATE_LIMIT_MAX, timeWindow: '1 minute' } } }, async (req, reply) => {
    const b = parse(
      z.object({ message: z.string().max(1000), stack: z.string().max(6000).optional(), screen: z.string().max(200).optional(), appVersion: z.string().max(30).optional(), platform: z.string().max(20).optional() }).strict(),
      req.body,
    );
    reportError(ctx.cfg, req.log, { source: 'mobile', name: 'ClientError', message: b.message, stack: b.stack, where: b.screen, appVersion: b.appVersion, platform: b.platform, requestId: String(req.id) });
    return reply.status(204).send();
  });

  app.get('/help/articles', async (req) => {
    const q = z.object({ q: z.string().max(80).optional(), category: z.string().max(40).optional() }).parse(req.query);
    const rows = await ctx.db.sql.many<{ id: string; slug: string; category: string; title: string; body: string; updated_at: Date }>(
      `SELECT * FROM help_articles WHERE published AND ($1::text IS NULL OR category=$1)
         AND ($2::text IS NULL OR lower(title) LIKE $2 OR lower(body) LIKE $2) ORDER BY category, title`,
      [q.category ?? null, q.q ? `%${q.q.toLowerCase()}%` : null],
    );
    return { items: rows.map<HelpArticleDTO>((r) => ({ id: r.id, slug: r.slug, category: r.category, title: r.title, body: r.body, updatedAt: iso(r.updated_at)! })) };
  });

  app.get('/help/articles/:slug', async (req) => {
    const { slug } = z.object({ slug: z.string().max(80) }).parse(req.params);
    const r = await ctx.db.sql.maybe<{ id: string; slug: string; category: string; title: string; body: string; updated_at: Date }>(`SELECT * FROM help_articles WHERE slug=$1 AND published`, [slug]);
    if (!r) throw notFound('Article');
    return { id: r.id, slug: r.slug, category: r.category, title: r.title, body: r.body, updatedAt: iso(r.updated_at) };
  });

  app.post('/support/tickets', { config: { rateLimit: { max: 10 * app.ctx.cfg.ROUTE_RATE_LIMIT_SCALE, timeWindow: '1 minute' } } }, async (req, reply) => {
    const user = requireUser(req);
    const input = parse(supportTicketSchema, req.body);
    if (input.dealId) await loadDealForUser(ctx.db.sql, input.dealId, user);
    const t = await ctx.db.tx(async (sql) => {
      const ticket = await sql.one<{ id: string; reference: string }>(
        `INSERT INTO support_tickets (requester_user_id, deal_id, subject, category, status) VALUES ($1,$2,$3,$4,$5) RETURNING id, reference`,
        // Payment, dispute and personal-data requests (PDPL rights) always go to a human with escalation priority.
        [user.id, input.dealId ?? null, input.subject, input.category, ['payments', 'payouts', 'disputes', 'privacy'].includes(input.category) ? 'escalated' : 'open'],
      );
      await sql.exec(`INSERT INTO support_messages (ticket_id, author_user_id, author_role, body) VALUES ($1,$2,$3,$4)`, [ticket.id, user.id, user.role, input.body]);
      return ticket;
    });
    return reply.status(201).send({ id: t.id, reference: t.reference });
  });

  app.get('/support/tickets', async (req) => {
    const user = requireUser(req);
    const rows = await ctx.db.sql.many<{ id: string; reference: string; subject: string; category: string; status: SupportTicketDTO['status']; deal_id: string | null; created_at: Date; updated_at: Date }>(
      `SELECT * FROM support_tickets WHERE requester_user_id=$1 ORDER BY updated_at DESC LIMIT 100`,
      [user.id],
    );
    return { items: rows.map<SupportTicketDTO>((r) => ({ id: r.id, reference: r.reference, subject: r.subject, category: r.category, status: r.status, dealId: r.deal_id, createdAt: iso(r.created_at)!, updatedAt: iso(r.updated_at)! })) };
  });

  app.get('/support/tickets/:id', async (req) => {
    const user = requireUser(req);
    const { id } = idParam.parse(req.params);
    const t = await ctx.db.sql.maybe<{ id: string; reference: string; subject: string; category: string; status: SupportTicketDTO['status']; deal_id: string | null; created_at: Date; updated_at: Date; requester_user_id: string }>(
      `SELECT * FROM support_tickets WHERE id=$1`,
      [id],
    );
    if (!t || t.requester_user_id !== user.id) throw notFound('Ticket');
    const msgs = await ctx.db.sql.many<{ id: string; author_role: string; full_name: string; body: string; created_at: Date }>(
      `SELECT m.id, m.author_role, u.full_name, m.body, m.created_at FROM support_messages m JOIN users u ON u.id=m.author_user_id WHERE m.ticket_id=$1 AND NOT m.internal ORDER BY m.created_at`,
      [id],
    );
    return {
      id: t.id, reference: t.reference, subject: t.subject, category: t.category, status: t.status, dealId: t.deal_id, createdAt: iso(t.created_at), updatedAt: iso(t.updated_at),
      messages: msgs.map((m) => ({ id: m.id, authorRole: m.author_role, authorName: m.author_role === 'support' || m.author_role === 'admin' ? 'Support team' : m.full_name, body: m.body, createdAt: iso(m.created_at)! })),
    };
  });

  app.post('/support/tickets/:id/messages', { config: { rateLimit: { max: 30 * app.ctx.cfg.ROUTE_RATE_LIMIT_SCALE, timeWindow: '1 minute' } } }, async (req, reply) => {
    const user = requireUser(req);
    const { id } = idParam.parse(req.params);
    const { body } = parse(supportReplySchema, req.body);
    const t = await ctx.db.sql.maybe<{ requester_user_id: string; status: string }>(`SELECT requester_user_id, status FROM support_tickets WHERE id=$1`, [id]);
    if (!t || t.requester_user_id !== user.id) throw notFound('Ticket');
    await ctx.db.sql.exec(`INSERT INTO support_messages (ticket_id, author_user_id, author_role, body) VALUES ($1,$2,$3,$4)`, [id, user.id, user.role, body]);
    await ctx.db.sql.exec(`UPDATE support_tickets SET status=CASE WHEN status IN ('closed','pending_user') THEN 'open' ELSE status END WHERE id=$1`, [id]);
    return reply.status(201).send({ ok: true });
  });

  // ----- Notifications -----
  app.get('/notifications', async (req) => {
    const user = requireUser(req);
    const q = z.object({ cursor: z.coerce.number().int().nonnegative().default(0) }).parse(req.query);
    const rows = await ctx.db.sql.many<{ id: string; type: NotificationDTO['type']; title: string; body: string; deal_id: string | null; read_at: Date | null; created_at: Date }>(
      `SELECT * FROM notifications WHERE user_id=$1 ORDER BY created_at DESC LIMIT 31 OFFSET $2`,
      [user.id, q.cursor],
    );
    const unread = await ctx.db.sql.one<{ n: number }>(`SELECT count(*)::int AS n FROM notifications WHERE user_id=$1 AND read_at IS NULL`, [user.id]);
    return {
      items: rows.slice(0, 30).map<NotificationDTO>((r) => ({ id: r.id, type: r.type, title: r.title, body: r.body, dealId: r.deal_id, readAt: iso(r.read_at), createdAt: iso(r.created_at)! })),
      nextCursor: rows.length > 30 ? q.cursor + 30 : null,
      unreadCount: unread.n,
    };
  });

  app.post('/notifications/read', async (req, reply) => {
    const user = requireUser(req);
    const { ids } = z.object({ ids: z.array(z.string().uuid()).max(100).optional() }).parse(req.body ?? {});
    if (ids?.length) await ctx.db.sql.exec(`UPDATE notifications SET read_at=now() WHERE user_id=$1 AND id = ANY($2::uuid[]) AND read_at IS NULL`, [user.id, ids]);
    else await ctx.db.sql.exec(`UPDATE notifications SET read_at=now() WHERE user_id=$1 AND read_at IS NULL`, [user.id]);
    return reply.status(204).send();
  });
}
