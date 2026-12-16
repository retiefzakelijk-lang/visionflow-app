/**
 * Two-step upload: POST /v1/uploads -> { uploadId, uploadUrl }, then PUT the raw bytes to
 * uploadUrl with the declared content-type (the server sniffs magic bytes).
 */
import { Platform } from 'react-native';
import { UPLOAD_LIMITS, type UploadPurpose, type UploadTicketDTO } from '@cm/shared';
import { api } from '@/api';
import { ApiError, toApiError } from '@/api/errors';
import { formatBytes } from './format';

export interface LocalFile {
  uri: string;
  name: string;
  mimeType: string;
  size?: number | null;
  kind: 'image' | 'video' | 'document';
  durationSeconds?: number | null;
  width?: number;
  height?: number;
}

const EXT_MIME: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  heic: 'image/heic',
  mp4: 'video/mp4',
  mov: 'video/quicktime',
  webm: 'video/webm',
  pdf: 'application/pdf',
};

export function guessMime(name: string, fallback: string): string {
  const ext = name.split('.').pop()?.toLowerCase() ?? '';
  return EXT_MIME[ext] ?? fallback;
}

/** Client-side check mirroring UPLOAD_LIMITS (server enforces the real limits). */
export function validateLocalFile(file: Pick<LocalFile, 'mimeType' | 'size' | 'kind'>): string | null {
  const lim = UPLOAD_LIMITS[file.kind];
  if (!(lim.mime as readonly string[]).includes(file.mimeType)) {
    return file.kind === 'video' ? 'Use an MP4, MOV or WebM video.' : file.kind === 'image' ? 'Use a JPEG, PNG, WebP or HEIC image.' : 'Use a PDF, JPEG or PNG file.';
  }
  if (file.size && file.size > lim.maxBytes) return `This file is larger than ${formatBytes(lim.maxBytes)}.`;
  return null;
}

async function readBlob(uri: string): Promise<Blob> {
  const res = await fetch(uri);
  return res.blob();
}

export async function uploadFile(
  file: LocalFile,
  purpose: UploadPurpose,
  opts: { dealId?: string | null; onProgress?: (fraction: number) => void } = {},
): Promise<{ uploadId: string }> {
  const problem = validateLocalFile(file);
  if (problem) throw new ApiError(400, 'INVALID_FILE', problem);

  let blob: Blob | null = null;
  let size = file.size ?? null;
  if (Platform.OS === 'web' || !size) {
    blob = await readBlob(file.uri);
    size = blob.size;
  }
  const ticket = await api.post<UploadTicketDTO>('/v1/uploads', {
    purpose,
    fileName: file.name,
    mimeType: file.mimeType,
    sizeBytes: size,
    dealId: opts.dealId ?? null,
  });

  opts.onProgress?.(0.05);
  if (Platform.OS !== 'web') {
    // Native: stream the file from disk with progress, no JS memory copy.
    const FileSystem = await import('expo-file-system/legacy');
    const task = FileSystem.createUploadTask(
      ticket.uploadUrl,
      file.uri,
      { httpMethod: 'PUT', uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT, headers: { 'content-type': file.mimeType } },
      (p) => {
        if (p.totalBytesExpectedToSend > 0) opts.onProgress?.(p.totalBytesSent / p.totalBytesExpectedToSend);
      },
    );
    const res = await task.uploadAsync();
    if (!res || res.status < 200 || res.status >= 300) {
      let body: unknown = null;
      try {
        body = res ? JSON.parse(res.body) : null;
      } catch {
        body = null;
      }
      throw toApiError(res?.status ?? 0, body);
    }
  } else {
    let res: Response;
    try {
      res = await fetch(ticket.uploadUrl, { method: 'PUT', headers: { 'content-type': file.mimeType }, body: blob });
    } catch {
      throw new ApiError(0, 'NETWORK_ERROR', 'Your file could not be uploaded. Check your connection and try again.');
    }
    if (!res.ok) {
      let body: unknown = null;
      try {
        body = await res.json();
      } catch {
        body = null;
      }
      throw toApiError(res.status, body);
    }
  }
  opts.onProgress?.(1);
  return { uploadId: ticket.uploadId };
}
