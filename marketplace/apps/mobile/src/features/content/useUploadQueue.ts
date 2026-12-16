import { useCallback, useRef, useState } from 'react';
import type { UploadPurpose } from '@cm/shared';
import { errorMessage } from '@/api/errors';
import { pickMedia, type MediaKind } from '@/lib/pickers';
import { uploadFile, validateLocalFile, type LocalFile } from '@/lib/upload';

export interface QueuedFile {
  key: string;
  file: LocalFile;
  status: 'uploading' | 'done' | 'error';
  progress: number;
  uploadId?: string;
  error?: string;
}

/** Pick + upload files with per-file progress, retry and removal. */
export function useUploadQueue(purpose: UploadPurpose, opts: { dealId?: string | null; max?: number } = {}) {
  const [items, setItems] = useState<QueuedFile[]>([]);
  const [pickError, setPickError] = useState<string | null>(null);
  const counter = useRef(0);
  const max = opts.max ?? 10;

  const patch = (key: string, p: Partial<QueuedFile>) => setItems((xs) => xs.map((x) => (x.key === key ? { ...x, ...p } : x)));

  const start = useCallback(
    async (key: string, file: LocalFile) => {
      patch(key, { status: 'uploading', progress: 0, error: undefined });
      try {
        const { uploadId } = await uploadFile(file, purpose, { dealId: opts.dealId, onProgress: (f) => patch(key, { progress: f }) });
        patch(key, { status: 'done', progress: 1, uploadId });
      } catch (e) {
        patch(key, { status: 'error', error: errorMessage(e) || 'Your file could not be uploaded. Check your connection and try again.' });
      }
    },
    [purpose, opts.dealId],
  );

  const pick = useCallback(
    async (kind: MediaKind) => {
      setPickError(null);
      const remaining = max - items.length;
      if (remaining <= 0) {
        setPickError(`You can add up to ${max} files.`);
        return;
      }
      const files = await pickMedia(kind, { multiple: remaining > 1, limit: remaining });
      if (files === 'denied') {
        setPickError('Allow photo library access in your device settings to choose files.');
        return;
      }
      for (const file of files.slice(0, remaining)) {
        const key = `f${++counter.current}`;
        const problem = validateLocalFile(file);
        setItems((xs) => [...xs, { key, file, status: problem ? 'error' : 'uploading', progress: 0, error: problem ?? undefined }]);
        if (!problem) await start(key, file);
      }
    },
    [items.length, max, start],
  );

  const retry = (key: string) => {
    const item = items.find((x) => x.key === key);
    if (item) void start(key, item.file);
  };
  const remove = (key: string) => setItems((xs) => xs.filter((x) => x.key !== key));
  const reset = () => setItems([]);

  const uploadIds = items.filter((x) => x.status === 'done' && x.uploadId).map((x) => x.uploadId!);
  const busy = items.some((x) => x.status === 'uploading');
  return { items, pick, retry, remove, reset, uploadIds, busy, pickError };
}
