import { createCipheriv, createDecipheriv, createHash, randomBytes, type DecipherGCM } from 'node:crypto';
import { Readable } from 'node:stream';
import { UploadTooLargeError, type StorageProvider, type StoredObjectInfo } from './types';

/**
 * Encrypts selected files (ID documents) before they reach storage, so a copy of the storage bucket
 * alone shows nothing. AES-256-GCM. Stored form: "CMENC1" + 12 byte IV + ciphertext + 16 byte tag.
 * Files written before encryption existed have no marker and are served as they are.
 */
const MAGIC = Buffer.from('CMENC1');
const IV = 12;
const TAG = 16;

export class EncryptedStorage implements StorageProvider {
  constructor(
    private readonly inner: StorageProvider,
    private readonly key: Buffer,
    private readonly shouldEncrypt: (key: string) => boolean,
  ) {}
  get name() {
    return `${this.inner.name}+encrypted`;
  }

  async put(key: string, body: Readable, maxBytes: number): Promise<StoredObjectInfo> {
    if (!this.shouldEncrypt(key)) return this.inner.put(key, body, maxBytes);
    // Some callers hand over the whole file as a buffer instead of a stream.
    const source = (body instanceof Uint8Array ? [body] : body) as AsyncIterable<unknown>;
    const hash = createHash('sha256');
    let size = 0;
    let head = Buffer.alloc(0);
    const iv = randomBytes(IV);
    const cipher = createCipheriv('aes-256-gcm', this.key, iv);
    async function* sealed() {
      yield MAGIC;
      yield iv;
      for await (const chunk of source) {
        const c = Buffer.from(chunk as Buffer);
        size += c.length;
        if (size > maxBytes) throw new UploadTooLargeError('File exceeds the size limit');
        if (head.length < 64) head = Buffer.concat([head, c.subarray(0, 64 - head.length)]);
        hash.update(c);
        yield cipher.update(c);
      }
      yield cipher.final();
      yield cipher.getAuthTag();
    }
    await this.inner.put(key, Readable.from(sealed()), maxBytes + MAGIC.length + IV + TAG + 1024);
    return { sizeBytes: size, sha256: hash.digest('hex'), head };
  }

  async get(key: string): Promise<Readable> {
    const src = await this.inner.get(key);
    if (!this.shouldEncrypt(key)) return src;
    const k = this.key;
    async function* open() {
      let buf = Buffer.alloc(0);
      let decipher: DecipherGCM | null = null;
      let plain = false;
      for await (const chunk of src) {
        buf = Buffer.concat([buf, Buffer.from(chunk as Buffer)]);
        if (plain) {
          yield buf;
          buf = Buffer.alloc(0);
          continue;
        }
        if (!decipher) {
          if (buf.length < MAGIC.length + IV) continue;
          if (!buf.subarray(0, MAGIC.length).equals(MAGIC)) {
            plain = true;
            yield buf;
            buf = Buffer.alloc(0);
            continue;
          }
          decipher = createDecipheriv('aes-256-gcm', k, buf.subarray(MAGIC.length, MAGIC.length + IV));
          buf = buf.subarray(MAGIC.length + IV);
        }
        if (buf.length > TAG) {
          yield decipher.update(buf.subarray(0, buf.length - TAG));
          buf = buf.subarray(buf.length - TAG);
        }
      }
      if (plain) return;
      if (!decipher) {
        yield buf; // shorter than the marker: an old plain file
        return;
      }
      if (buf.length < TAG) throw new Error('Stored file is damaged');
      decipher.setAuthTag(buf);
      yield decipher.final();
    }
    return Readable.from(open());
  }

  remove(key: string): Promise<void> {
    return this.inner.remove(key);
  }
}
