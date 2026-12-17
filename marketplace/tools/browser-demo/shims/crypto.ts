/** Browser implementation of the node:crypto functions the API uses. */
import { sha256 } from '@noble/hashes/sha2';
import { sha1 } from '@noble/hashes/legacy';
import { hmac } from '@noble/hashes/hmac';
import { scryptAsync } from '@noble/hashes/scrypt';
import { gcm } from '@noble/ciphers/aes';
import { Buffer } from 'buffer';

const algos = { sha256, sha1 } as const;
type Algo = keyof typeof algos;
const bytes = (v: string | Uint8Array) => (typeof v === 'string' ? new TextEncoder().encode(v) : v);

class Digest {
  private parts: Uint8Array[] = [];
  constructor(private readonly make: (data: Uint8Array) => Uint8Array) {}
  update(v: string | Uint8Array) { this.parts.push(bytes(v)); return this; }
  digest(enc?: string): Buffer | string {
    const all = Buffer.concat(this.parts.map((p) => Buffer.from(p)));
    const out = Buffer.from(this.make(all));
    return enc ? out.toString(enc as BufferEncoding) : out;
  }
}

export function createHash(alg: Algo) { return new Digest((d) => algos[alg](d)); }
export function createHmac(alg: Algo, key: string | Uint8Array) { return new Digest((d) => hmac(algos[alg], bytes(key), d)); }
export function randomBytes(n: number) { return Buffer.from(crypto.getRandomValues(new Uint8Array(n))); }
export function randomUUID() { return crypto.randomUUID(); }
export function randomInt(a: number, b?: number) {
  const [min, max] = b === undefined ? [0, a] : [a, b];
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return min + (buf[0]! % (max - min));
}
export function timingSafeEqual(a: Uint8Array, b: Uint8Array) {
  if (a.length !== b.length) throw new RangeError('Input buffers must have the same byte length');
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a[i]! ^ b[i]!;
  return d === 0;
}
export function scrypt(pw: string, salt: Uint8Array, keylen: number, opts: { N: number; r: number; p: number }, cb: (e: unknown, k?: Buffer) => void) {
  scryptAsync(bytes(pw), salt, { N: opts.N, r: opts.r, p: opts.p, dkLen: keylen, asyncTick: 25 }).then((k) => cb(null, Buffer.from(k)), cb);
}

/** AES-256-GCM only, which is all the API uses (see apps/api/src/auth/secretbox.ts). */
class GcmCipher {
  private chunks: Uint8Array[] = [];
  private tag: Buffer | null = null;
  constructor(private readonly key: Uint8Array, private readonly iv: Uint8Array) {}
  update(v: string | Uint8Array, enc?: string) {
    this.chunks.push(typeof v === 'string' ? Buffer.from(v, (enc ?? 'utf8') as BufferEncoding) : v);
    return Buffer.alloc(0);
  }
  final() {
    const out = gcm(this.key, this.iv).encrypt(Buffer.concat(this.chunks.map((c) => Buffer.from(c))));
    this.tag = Buffer.from(out.slice(out.length - 16));
    return Buffer.from(out.slice(0, out.length - 16));
  }
  getAuthTag() { if (!this.tag) throw new Error('Auth tag is only available after final()'); return this.tag; }
}
class GcmDecipher {
  private chunks: Uint8Array[] = [];
  private tag: Uint8Array | null = null;
  constructor(private readonly key: Uint8Array, private readonly iv: Uint8Array) {}
  setAuthTag(t: Uint8Array) { this.tag = t; return this; }
  update(v: Uint8Array) { this.chunks.push(v); return Buffer.alloc(0); }
  final() {
    if (!this.tag) throw new Error('Unsupported state or unable to authenticate data');
    const all = Buffer.concat([...this.chunks.map((c) => Buffer.from(c)), Buffer.from(this.tag)]);
    try { return Buffer.from(gcm(this.key, this.iv).decrypt(all)); } catch { throw new Error('Unsupported state or unable to authenticate data'); }
  }
}
export function createCipheriv(alg: string, key: Uint8Array, iv: Uint8Array) {
  if (alg !== 'aes-256-gcm') throw new Error(`Unsupported cipher in the browser demo: ${alg}`);
  return new GcmCipher(key, iv);
}
export function createDecipheriv(alg: string, key: Uint8Array, iv: Uint8Array) {
  if (alg !== 'aes-256-gcm') throw new Error(`Unsupported cipher in the browser demo: ${alg}`);
  return new GcmDecipher(key, iv);
}
export default { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, randomUUID, randomInt, timingSafeEqual, scrypt };
