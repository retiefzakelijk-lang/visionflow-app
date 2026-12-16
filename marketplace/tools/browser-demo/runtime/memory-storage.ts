/**
 * In-memory object storage for the browser demo. Exported under the LocalDiskStorage name so
 * the API's own buildContext() picks it up unchanged.
 */
import { createHash } from 'node:crypto';
import { UploadTooLargeError, type StoredObjectInfo } from '../../../apps/api/src/providers/storage/types';

export const objects: Map<string, Uint8Array> = ((globalThis as unknown as { __demoObjects?: Map<string, Uint8Array> }).__demoObjects ??= new Map());

async function toBytes(body: unknown): Promise<Uint8Array> {
  if (body instanceof Uint8Array) return body;
  const chunks: Uint8Array[] = [];
  for await (const c of body as AsyncIterable<Uint8Array>) chunks.push(c);
  const out = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
  let o = 0;
  for (const c of chunks) { out.set(c, o); o += c.length; }
  return out;
}

export class LocalDiskStorage {
  readonly name = 'memory';
  constructor(_root?: string) {}
  async put(key: string, body: unknown, maxBytes: number): Promise<StoredObjectInfo> {
    const data = await toBytes(body);
    if (data.length > maxBytes) throw new UploadTooLargeError('File exceeds the size limit');
    objects.set(key, data);
    const B = (globalThis as unknown as { Buffer: { from(u: Uint8Array): never } }).Buffer;
    return { sizeBytes: data.length, sha256: createHash('sha256').update(data).digest('hex') as string, head: B.from(data.subarray(0, 64)) };
  }
  async get(key: string) {
    const d = objects.get(key);
    if (!d) throw new Error('Object not found');
    return (globalThis as unknown as { Buffer: { from(u: Uint8Array): unknown } }).Buffer.from(d);
  }
  async remove(key: string) { objects.delete(key); }
}
