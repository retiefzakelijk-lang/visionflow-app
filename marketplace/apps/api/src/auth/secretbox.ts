/**
 * Encrypts small secrets before they are stored (authenticator keys), so a copy of the database
 * alone is not enough to use them. AES-256-GCM with a key derived from DATA_ENCRYPTION_KEY.
 * Stored form: enc:v1:<iv>:<tag>:<ciphertext>, all base64url.
 */
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from 'node:crypto';
import type { Config } from '../config';

const PREFIX = 'enc:v1:';

function keyFor(cfg: Pick<Config, 'DATA_ENCRYPTION_KEY' | 'JWT_SECRET'>): Buffer {
  // Outside production the key may be left unset; it is then derived from JWT_SECRET.
  return createHash('sha256').update(`cm-data-key:${cfg.DATA_ENCRYPTION_KEY ?? cfg.JWT_SECRET}`).digest();
}

export function sealSecret(cfg: Pick<Config, 'DATA_ENCRYPTION_KEY' | 'JWT_SECRET'>, plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', keyFor(cfg), iv);
  const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return `${PREFIX}${iv.toString('base64url')}:${cipher.getAuthTag().toString('base64url')}:${data.toString('base64url')}`;
}

/** Returns null if the value cannot be decrypted (wrong key or altered data). */
export function openSecret(cfg: Pick<Config, 'DATA_ENCRYPTION_KEY' | 'JWT_SECRET'>, stored: string): string | null {
  // Values written before encryption was added are plain; they are re-sealed on next sign-in.
  if (!stored.startsWith(PREFIX)) return stored;
  const [iv, tag, data] = stored.slice(PREFIX.length).split(':');
  if (!iv || !tag || !data) return null;
  try {
    const decipher = createDecipheriv('aes-256-gcm', keyFor(cfg), Buffer.from(iv, 'base64url'));
    decipher.setAuthTag(Buffer.from(tag, 'base64url'));
    return Buffer.concat([decipher.update(Buffer.from(data, 'base64url')), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}

export function isSealed(stored: string): boolean {
  return stored.startsWith(PREFIX);
}

/** Keyed hash for one-time codes: without the server key, stored hashes cannot be brute-forced. */
export function codeHash(cfg: Pick<Config, 'JWT_SECRET'>, value: string): string {
  return createHmac('sha256', `cm-code:${cfg.JWT_SECRET}`).update(value).digest('hex');
}

/** Separate key for stored files, derived from the same secret so there is one thing to rotate. */
export function fileKeyFor(cfg: Pick<Config, 'DATA_ENCRYPTION_KEY' | 'JWT_SECRET'>): Buffer {
  return createHash('sha256').update(`cm-file-key:${cfg.DATA_ENCRYPTION_KEY ?? cfg.JWT_SECRET}`).digest();
}
