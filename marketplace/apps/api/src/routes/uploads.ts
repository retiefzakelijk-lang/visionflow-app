import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { createUploadSchema, type UploadTicketDTO } from '@cm/shared';
import { audit } from '../lib/audit';
import { AppError, forbidden, notFound } from '../lib/errors';
import { mimeMatches, sniffMime } from '../providers/storage/sniff';
import { UploadTooLargeError } from '../providers/storage/types';
import { loadDealForUser } from '../services/deals';
import { fileUrl, isPrivatePurpose, limitsFor, validateUploadRequest } from '../services/uploads';
import { parse, requireUser } from '../server';

/** 3 GB a day per account: several full-length videos with revisions, far below abuse levels. */
export const DAILY_UPLOAD_BYTES = 3 * 1024 * 1024 * 1024;

export async function uploadRoutes(app: FastifyInstance) {
  const ctx = app.ctx;

  /** Step 1: request an upload slot. Returns a short-lived signed PUT URL. */
  app.post('/uploads', { config: { rateLimit: { max: 60 * app.ctx.cfg.ROUTE_RATE_LIMIT_SCALE, timeWindow: '1 minute' } } }, async (req, reply) => {
    const user = requireUser(req);
    const input = parse(createUploadSchema, req.body);
    validateUploadRequest(input.purpose, input.mimeType, input.sizeBytes);
    if (input.dealId) await loadDealForUser(ctx.db.sql, input.dealId, user);
    const creatorOnly = ['avatar', 'portfolio', 'permit_document', 'content', 'post_evidence', 'metrics_evidence'];
    if (creatorOnly.includes(input.purpose) && user.role !== 'creator') throw forbidden('This upload type is for creators');
    if ((input.purpose === 'logo' || input.purpose === 'brand_asset') && user.role !== 'business') throw forbidden('This upload type is for businesses');
    // Daily allowance per account, so one account cannot fill the storage.
    const used = await ctx.db.sql.one<{ bytes: string }>(
      `SELECT COALESCE(sum(COALESCE(size_bytes, declared_size_bytes)),0)::text AS bytes FROM uploads WHERE owner_user_id=$1 AND created_at > now() - interval '24 hours' AND status <> 'rejected'`,
      [user.id],
    );
    if (Number(used.bytes) + input.sizeBytes > DAILY_UPLOAD_BYTES) {
      throw new AppError(429, 'UPLOAD_QUOTA', 'You have reached today\'s upload limit. Try again tomorrow or contact support.');
    }
    const id = randomUUID();
    const ext = input.fileName.includes('.') ? input.fileName.split('.').pop()!.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8) : 'bin';
    await ctx.db.sql.exec(
      `INSERT INTO uploads (id, owner_user_id, purpose, deal_id, storage_key, file_name, mime_type, declared_size_bytes, is_public)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [id, user.id, input.purpose, input.dealId ?? null, `${input.purpose}/${user.id}/${id}.${ext}`, input.fileName, input.mimeType, input.sizeBytes, !isPrivatePurpose(input.purpose)],
    );
    const signed = ctx.signer.sign('put', id, 15 * 60);
    const ticket: UploadTicketDTO = { uploadId: id, uploadUrl: signed.url, method: 'PUT', headers: { 'content-type': input.mimeType }, expiresAt: signed.expiresAt.toISOString() };
    return reply.status(201).send(ticket);
  });

  app.get('/uploads/:id', async (req) => {
    const user = requireUser(req);
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const u = await ctx.db.sql.maybe<{ id: string; owner_user_id: string; purpose: string; file_name: string; mime_type: string; size_bytes: number | null; declared_size_bytes: number; status: string }>(
      `SELECT * FROM uploads WHERE id=$1`,
      [id],
    );
    if (!u || u.owner_user_id !== user.id) throw notFound('Upload');
    return { id: u.id, purpose: u.purpose, fileName: u.file_name, mimeType: u.mime_type, sizeBytes: u.size_bytes ?? u.declared_size_bytes, status: u.status, url: fileUrl(ctx, u.id, u.status) };
  });

  // Storage endpoints are authorised by the HMAC signature on the URL (like an S3 presigned URL).
  await app.register(async (storage) => {
    storage.removeAllContentTypeParsers();
    storage.addContentTypeParser('*', (_req, payload, done) => done(null, payload));

    storage.put('/storage/put/:id', { bodyLimit: 600 * 1024 * 1024 }, async (req, reply) => {
      const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
      const q = z.object({ exp: z.string().optional(), sig: z.string().optional() }).parse(req.query);
      if (!ctx.signer.verify('put', id, q.exp, q.sig)) throw new AppError(403, 'INVALID_SIGNATURE', 'This upload link is invalid or has expired');
      const up = await ctx.db.sql.maybe<{ id: string; storage_key: string; purpose: string; mime_type: string; declared_size_bytes: number; status: string; owner_user_id: string }>(
        `SELECT * FROM uploads WHERE id=$1`,
        [id],
      );
      if (!up) throw notFound('Upload');
      if (up.status !== 'pending') throw new AppError(409, 'ALREADY_UPLOADED', 'This file was already uploaded');
      const lim = limitsFor(up.purpose as never, up.mime_type);
      try {
        const info = await ctx.storage.put(up.storage_key, req.body as NodeJS.ReadableStream as never, Math.min(lim.maxBytes, up.declared_size_bytes * 1.05 + 1024));
        const sniffed = sniffMime(info.head);
        if (!mimeMatches(up.mime_type, sniffed)) {
          await ctx.storage.remove(up.storage_key);
          await ctx.db.sql.exec(`UPDATE uploads SET status='rejected', rejection_reason='content_type_mismatch' WHERE id=$1`, [id]);
          throw new AppError(400, 'FILE_TYPE_MISMATCH', 'The file contents do not match its type. Upload a valid image, video or PDF.');
        }
        // Malware scanning hook: no scanner is configured in this environment (recorded explicitly).
        await ctx.db.sql.exec(
          `UPDATE uploads SET status='uploaded', size_bytes=$2, sha256=$3, scan_status='unavailable', completed_at=now() WHERE id=$1`,
          [id, info.sizeBytes, info.sha256],
        );
        if (['permit_document', 'verification_document'].includes(up.purpose)) {
          await audit(ctx.db.sql, { id: up.owner_user_id, role: 'user' }, 'document.uploaded', 'upload', id, { purpose: up.purpose });
        }
        return reply.status(200).send({ id, status: 'uploaded', sizeBytes: info.sizeBytes });
      } catch (err) {
        if (err instanceof UploadTooLargeError) {
          await ctx.db.sql.exec(`UPDATE uploads SET status='rejected', rejection_reason='too_large' WHERE id=$1`, [id]);
          throw new AppError(413, 'FILE_TOO_LARGE', 'This file is larger than allowed.');
        }
        throw err;
      }
    });

    storage.get('/storage/get/:id', async (req, reply) => {
      const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
      const q = z.object({ exp: z.string().optional(), sig: z.string().optional() }).parse(req.query);
      if (!ctx.signer.verify('get', id, q.exp, q.sig)) throw new AppError(403, 'INVALID_SIGNATURE', 'This link is invalid or has expired');
      const up = await ctx.db.sql.maybe<{ storage_key: string; mime_type: string; status: string; file_name: string }>(`SELECT * FROM uploads WHERE id=$1`, [id]);
      if (!up || up.status !== 'uploaded') throw notFound('File');
      reply.header('content-type', up.mime_type);
      // Signed URLs are capability links meant to be embedded by the apps on other origins.
      reply.header('cross-origin-resource-policy', 'cross-origin');
      reply.header('x-content-type-options', 'nosniff');
      reply.header('cache-control', 'private, max-age=300');
      reply.header('content-disposition', `inline; filename="${up.file_name.replace(/[^\w.\- ]/g, '_')}"`);
      reply.header('x-content-type-options', 'nosniff');
      return reply.send(await ctx.storage.get(up.storage_key));
    });
  });
}
