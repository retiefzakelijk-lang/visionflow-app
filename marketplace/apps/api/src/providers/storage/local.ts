import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { Transform, type Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { UploadTooLargeError, type StorageProvider, type StoredObjectInfo } from './types';

/** Development storage on local disk (outside any web root). Not for production. */
export class LocalDiskStorage implements StorageProvider {
  readonly name = 'local';
  constructor(private readonly root: string) {}

  private resolve(key: string) {
    if (!/^[a-zA-Z0-9/_\-.]+$/.test(key) || key.includes('..')) throw new Error('Invalid storage key');
    return path.join(this.root, key);
  }

  async put(key: string, body: Readable, maxBytes: number): Promise<StoredObjectInfo> {
    const file = this.resolve(key);
    await mkdir(path.dirname(file), { recursive: true });
    const hash = createHash('sha256');
    let size = 0;
    const headChunks: Buffer[] = [];
    let headLen = 0;
    const meter = new Transform({
      transform(chunk: Buffer, _enc, cb) {
        size += chunk.length;
        if (size > maxBytes) return cb(new UploadTooLargeError('File exceeds the size limit'));
        if (headLen < 64) {
          headChunks.push(chunk.subarray(0, 64 - headLen));
          headLen += Math.min(chunk.length, 64 - headLen);
        }
        hash.update(chunk);
        cb(null, chunk);
      },
    });
    try {
      await pipeline(body, meter, createWriteStream(file));
    } catch (err) {
      await rm(file, { force: true });
      throw err;
    }
    return { sizeBytes: size, sha256: hash.digest('hex'), head: Buffer.concat(headChunks) };
  }

  async get(key: string): Promise<Readable> {
    return createReadStream(this.resolve(key));
  }

  async remove(key: string): Promise<void> {
    await rm(this.resolve(key), { force: true });
  }
}
