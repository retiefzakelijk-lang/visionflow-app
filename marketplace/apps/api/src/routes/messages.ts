import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { reportSchema, sendMessageSchema, type ConversationDTO, type MessageDTO } from '@cm/shared';
import { forbidden, notFound } from '../lib/errors';
import { initials, iso } from '../lib/format';
import { notify } from '../services/notifications';
import { assertOwnedUploads, fileUrl, PRIVATE_TTL } from '../services/uploads';
import { parse, requireUser } from '../server';
import type { AuthUser } from '../context';
import type { Sql } from '../db';

async function loadConversation(sql: Sql, id: string, user: AuthUser) {
  const c = await sql.maybe<{ id: string; deal_id: string | null; business_id: string; creator_id: string }>(`SELECT * FROM conversations WHERE id=$1`, [id]);
  if (!c) throw notFound('Conversation');
  const staff = (user.role === 'admin' || user.role === 'support') && user.mfa;
  const role = user.businessId === c.business_id ? 'business' : user.creatorId === c.creator_id ? 'creator' : staff ? 'admin' : null;
  if (!role) throw notFound('Conversation');
  return { c, role };
}

export async function messageRoutes(app: FastifyInstance) {
  const ctx = app.ctx;

  app.get('/conversations', async (req) => {
    const user = requireUser(req);
    const isBiz = user.role === 'business';
    const owner = isBiz ? user.businessId : user.creatorId;
    if (!owner) return { items: [] };
    const rows = await ctx.db.sql.many<{
      id: string; deal_id: string | null; cp_id: string; cp_name: string; cp_avatar: string | null; last_body: string | null; last_at: Date | null; unread: number;
    }>(
      `SELECT c.id, c.deal_id,
              ${isBiz ? 'cp.id' : 'b.id'} AS cp_id, ${isBiz ? 'cp.display_name' : 'b.business_name'} AS cp_name, ${isBiz ? 'cp.avatar_upload_id' : 'b.logo_upload_id'} AS cp_avatar,
              lm.body AS last_body, lm.created_at AS last_at,
              (SELECT count(*)::int FROM messages m WHERE m.conversation_id=c.id AND m.created_at > COALESCE(r.last_read_at, 'epoch') AND COALESCE(m.sender_user_id::text,'') <> $2::text) AS unread
         FROM conversations c
         JOIN business_profiles b ON b.id=c.business_id
         JOIN creator_profiles cp ON cp.id=c.creator_id
         LEFT JOIN deals d ON d.id=c.deal_id
         LEFT JOIN conversation_reads r ON r.conversation_id=c.id AND r.user_id=$2::uuid
         LEFT JOIN LATERAL (SELECT body, created_at FROM messages WHERE conversation_id=c.id ORDER BY created_at DESC LIMIT 1) lm ON true
        WHERE ${isBiz ? 'c.business_id' : 'c.creator_id'} = $1 AND (d.status IS NULL OR d.status <> 'draft')
        ORDER BY c.last_message_at DESC NULLS LAST LIMIT 100`,
      [owner, user.id],
    );
    const items: ConversationDTO[] = rows.map((r) => ({
      id: r.id,
      dealId: r.deal_id,
      counterpart: { id: r.cp_id, name: r.cp_name, avatarUrl: fileUrl(ctx, r.cp_avatar), initials: initials(r.cp_name), verified: false },
      lastMessage: r.last_body ? { body: r.last_body, createdAt: iso(r.last_at)! } : null,
      unreadCount: r.unread,
    }));
    return { items, totalUnread: items.reduce((a, c) => a + c.unreadCount, 0) };
  });

  app.get('/conversations/:id/messages', async (req) => {
    const user = requireUser(req);
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const q = z.object({ before: z.string().datetime().optional(), limit: z.coerce.number().int().min(1).max(100).default(50) }).parse(req.query);
    await loadConversation(ctx.db.sql, id, user);
    const rows = await ctx.db.sql.many<{
      id: string; sender_user_id: string | null; sender_role: MessageDTO['senderRole']; kind: MessageDTO['kind']; body: string; offer_version_id: string | null; attachment_upload_ids: string[]; created_at: Date; sender_name: string | null;
    }>(
      `SELECT m.*, u.full_name AS sender_name FROM messages m LEFT JOIN users u ON u.id=m.sender_user_id
        WHERE m.conversation_id=$1 AND ($2::timestamptz IS NULL OR m.created_at < $2) ORDER BY m.created_at DESC LIMIT $3`,
      [id, q.before ?? null, q.limit + 1],
    );
    const atts = await ctx.db.sql.many<{ id: string; file_name: string; mime_type: string; status: string }>(
      `SELECT id, file_name, mime_type, status FROM uploads WHERE id = ANY($1::uuid[])`,
      [rows.flatMap((r) => r.attachment_upload_ids)],
    );
    const items: MessageDTO[] = rows.slice(0, q.limit).reverse().map((r) => ({
      id: r.id,
      conversationId: id,
      kind: r.kind,
      senderRole: r.sender_role,
      senderName: r.sender_role === 'system' ? null : r.sender_name,
      isMine: r.sender_user_id === user.id,
      body: r.body,
      offerVersionId: r.offer_version_id,
      attachments: r.attachment_upload_ids.map((aid) => {
        const a = atts.find((x) => x.id === aid);
        return { id: aid, url: a ? fileUrl(ctx, aid, a.status, PRIVATE_TTL) : null, fileName: a?.file_name ?? 'file', mimeType: a?.mime_type ?? 'application/octet-stream' };
      }),
      createdAt: iso(r.created_at)!,
    }));
    return { items, hasMore: rows.length > q.limit };
  });

  app.post('/conversations/:id/messages', { config: { rateLimit: { max: 60 * app.ctx.cfg.ROUTE_RATE_LIMIT_SCALE, timeWindow: '1 minute' } } }, async (req, reply) => {
    const user = requireUser(req);
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const input = parse(sendMessageSchema, req.body);
    if (user.status !== 'active') throw forbidden('Your account is restricted');
    const msg = await ctx.db.tx(async (sql) => {
      const { c, role } = await loadConversation(sql, id, user);
      if (role === 'admin') throw forbidden('Staff reply through support tickets');
      const other = await sql.one<{ uid: string; name: string }>(
        role === 'business'
          ? `SELECT user_id AS uid, display_name AS name FROM creator_profiles WHERE id=$1`
          : `SELECT owner_user_id AS uid, business_name AS name FROM business_profiles WHERE id=$1`,
        [role === 'business' ? c.creator_id : c.business_id],
      );
      const blocked = await sql.maybe(`SELECT 1 FROM user_blocks WHERE blocker_user_id=$1 AND blocked_user_id=$2`, [other.uid, user.id]);
      if (blocked) throw forbidden('You cannot message this account');
      await assertOwnedUploads(sql, input.attachmentUploadIds, user.id, ['message_attachment', 'brand_asset']);
      const m = await sql.one<{ id: string; created_at: Date }>(
        `INSERT INTO messages (conversation_id, sender_user_id, sender_role, kind, body, attachment_upload_ids) VALUES ($1,$2,$3,'text',$4,$5) RETURNING id, created_at`,
        [id, user.id, role, input.body, input.attachmentUploadIds],
      );
      await sql.exec(`UPDATE conversations SET last_message_at=now() WHERE id=$1`, [id]);
      await sql.exec(
        `INSERT INTO conversation_reads (conversation_id, user_id, last_read_at) VALUES ($1,$2,now()) ON CONFLICT (conversation_id, user_id) DO UPDATE SET last_read_at=now()`,
        [id, user.id],
      );
      const myName = role === 'business'
        ? (await sql.one<{ n: string }>(`SELECT business_name AS n FROM business_profiles WHERE id=$1`, [c.business_id])).n
        : (await sql.one<{ n: string }>(`SELECT display_name AS n FROM creator_profiles WHERE id=$1`, [c.creator_id])).n;
      await notify(ctx, sql, other.uid, 'message_new', { counterpart: myName }, c.deal_id);
      return m;
    });
    return reply.status(201).send({ id: msg.id, createdAt: iso(msg.created_at) });
  });

  app.post('/conversations/:id/read', async (req, reply) => {
    const user = requireUser(req);
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    await loadConversation(ctx.db.sql, id, user);
    await ctx.db.sql.exec(
      `INSERT INTO conversation_reads (conversation_id, user_id, last_read_at) VALUES ($1,$2,now()) ON CONFLICT (conversation_id, user_id) DO UPDATE SET last_read_at=now()`,
      [id, user.id],
    );
    return reply.status(204).send();
  });

  app.post('/reports', { config: { rateLimit: { max: 10 * app.ctx.cfg.ROUTE_RATE_LIMIT_SCALE, timeWindow: '1 minute' } } }, async (req, reply) => {
    const user = requireUser(req);
    const input = parse(reportSchema, req.body);
    if (input.targetType === 'message') {
      // Only someone in the conversation can report one of its messages.
      const m = await ctx.db.sql.maybe<{ conversation_id: string }>(`SELECT conversation_id FROM messages WHERE id=$1`, [input.targetId]);
      if (!m) throw notFound('Message');
      await loadConversation(ctx.db.sql, m.conversation_id, user);
    }
    await ctx.db.sql.exec(`INSERT INTO reports (reporter_user_id, target_type, target_id, reason) VALUES ($1,$2,$3,$4)`, [user.id, input.targetType, input.targetId, input.reason]);
    if (input.targetType === 'message') await ctx.db.sql.exec(`UPDATE messages SET reported_at=now() WHERE id=$1`, [input.targetId]);
    return reply.status(201).send({ message: 'Thanks. Our team will review this report.' });
  });
}
