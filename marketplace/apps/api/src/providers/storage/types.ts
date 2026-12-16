import type { Readable } from 'node:stream';

export interface StoredObjectInfo {
  sizeBytes: number;
  sha256: string;
  head: Buffer;
}

/**
 * Object storage abstraction. Private by default: files are only ever served through
 * short-lived signed URLs issued by the API after an authorisation check.
 * Production: implement an S3/Supabase Storage adapter with private buckets.
 */
export interface StorageProvider {
  readonly name: string;
  /** Streams `body` to storage, aborting if more than `maxBytes` arrive. */
  put(key: string, body: Readable, maxBytes: number): Promise<StoredObjectInfo>;
  get(key: string): Promise<Readable>;
  remove(key: string): Promise<void>;
}

export class UploadTooLargeError extends Error {}
