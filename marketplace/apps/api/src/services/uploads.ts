import { PRIVATE_UPLOAD_PURPOSES, UPLOAD_LIMITS, type UploadPurpose } from '@cm/shared';
import type { AppContext } from '../context';
import type { Sql } from '../db';
import { badRequest } from '../lib/errors';

const PUBLIC_TTL = 60 * 60; // profile imagery
export const PRIVATE_TTL = 15 * 60; // deal content, evidence, documents

/** Signed, short-lived URL for an upload id (caller must have authorised access to the parent record). */
export function fileUrl(ctx: AppContext, uploadId: string | null | undefined, status?: string, ttlSeconds: number = PUBLIC_TTL): string | null {
  if (!uploadId) return null;
  if (status && status !== 'uploaded') return null;
  return ctx.signer.sign('get', uploadId, ttlSeconds).url;
}

export function privateFileUrl(ctx: AppContext, uploadId: string): string {
  return ctx.signer.sign('get', uploadId, PRIVATE_TTL).url;
}

export function limitsFor(purpose: UploadPurpose, mime: string) {
  const imageOnly: UploadPurpose[] = ['avatar', 'logo'];
  const docs: UploadPurpose[] = ['permit_document', 'verification_document', 'dispute_evidence', 'metrics_evidence', 'post_evidence', 'message_attachment', 'brand_asset'];
  if (imageOnly.includes(purpose)) return UPLOAD_LIMITS.image;
  if (mime.startsWith('video/') && !['permit_document', 'verification_document'].includes(purpose)) return UPLOAD_LIMITS.video;
  if (docs.includes(purpose)) return { maxBytes: UPLOAD_LIMITS.document.maxBytes, mime: [...UPLOAD_LIMITS.document.mime, 'image/webp', 'image/heic'] };
  return UPLOAD_LIMITS.image;
}

export function validateUploadRequest(purpose: UploadPurpose, mime: string, size: number) {
  const lim = limitsFor(purpose, mime);
  if (!(lim.mime as readonly string[]).includes(mime)) {
    throw badRequest('This file type is not supported here', { mimeType: `Allowed: ${lim.mime.join(', ')}` });
  }
  if (size > lim.maxBytes) {
    throw badRequest('This file is too large', { sizeBytes: `Maximum ${Math.round(lim.maxBytes / 1024 / 1024)} MB` });
  }
  return lim;
}

export function isPrivatePurpose(p: string) {
  return (PRIVATE_UPLOAD_PURPOSES as readonly string[]).includes(p);
}

/** Ensures every id is a completed upload owned by `ownerId` with an allowed purpose. */
export async function assertOwnedUploads(
  sql: Sql,
  ids: string[],
  ownerId: string,
  purposes: UploadPurpose[],
  dealId?: string,
) {
  if (!ids.length) return [];
  const rows = await sql.many<{ id: string; purpose: string; status: string; deal_id: string | null; mime_type: string }>(
    `SELECT id, purpose, status, deal_id, mime_type FROM uploads WHERE id = ANY($1::uuid[]) AND owner_user_id=$2`,
    [ids, ownerId],
  );
  if (rows.length !== new Set(ids).size) throw badRequest('One or more files were not found');
  for (const r of rows) {
    if (r.status !== 'uploaded') throw badRequest('One or more files have not finished uploading');
    if (!(purposes as string[]).includes(r.purpose)) throw badRequest('One or more files were uploaded for a different purpose');
    if (dealId && r.deal_id && r.deal_id !== dealId) throw badRequest('One or more files belong to a different deal');
  }
  return rows;
}
