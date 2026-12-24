import { createHash } from 'node:crypto';
import type { Config } from '../config';
import { AppError } from '../lib/errors';

/**
 * Optional check of a new password against the Pwned Passwords range service
 * (NIST SP 800-63B-4 3.1.1.2). Only the first 5 characters of the password's SHA-1 hash leave the
 * server (k-anonymity); the password and the full hash never do. Off unless PASSWORD_BREACH_CHECK=true.
 * If the service cannot be reached the password is accepted: signing up must not depend on it.
 */
export async function isBreachedPassword(cfg: Pick<Config, 'PASSWORD_BREACH_CHECK'>, password: string, fetchFn: typeof fetch = fetch): Promise<boolean> {
  if (!cfg.PASSWORD_BREACH_CHECK) return false;
  const hash = createHash('sha1').update(password).digest('hex').toUpperCase();
  const prefix = hash.slice(0, 5);
  const suffix = hash.slice(5);
  try {
    const res = await fetchFn(`https://api.pwnedpasswords.com/range/${prefix}`, { headers: { 'Add-Padding': 'true' }, signal: AbortSignal.timeout(3000) });
    if (!res.ok) return false;
    const text = await res.text();
    return text.split('\n').some((line) => {
      const [s, count] = line.trim().split(':');
      return s === suffix && Number(count) > 0; // padded rows have a count of 0
    });
  } catch {
    return false;
  }
}

export async function assertPasswordNotBreached(cfg: Pick<Config, 'PASSWORD_BREACH_CHECK'>, password: string, fetchFn?: typeof fetch): Promise<void> {
  if (await isBreachedPassword(cfg, password, fetchFn)) {
    const message = 'This password appears in known data breaches. Choose a different one.';
    throw new AppError(400, 'PASSWORD_BREACHED', message, { password: message });
  }
}
