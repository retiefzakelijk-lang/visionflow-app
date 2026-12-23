import { createHash } from 'node:crypto';
import { AppError } from './errors';

/**
 * Password rules follow NIST SP 800-63B-4: length is the rule (15 or more, set in the shared schema),
 * there are no composition rules, and a password that is common, built from the person's own details,
 * or found in public breach data is refused.
 */

// Passwords that are long enough to pass the length rule but are among the most used ones.
const COMMON = new Set([
  'passwordpassword', 'password12345678', 'password123456789', 'passwordpassword1', 'iloveyouiloveyou', 'qwertyuiopasdfgh',
  'qwertyuiop123456', 'qwertyuiopasdfghjkl', '1234567890123456', '123456789012345', '12345678901234567', '1234567890qwerty',
  '1q2w3e4r5t6y7u8i', '1qaz2wsx3edc4rfv', 'abcdefghijklmnop', 'abcdefghijklmno', 'abcdefgh12345678', 'letmeinletmein1',
  'welcomewelcome1', 'administrator123', 'administrator1234', 'adminadminadmin1', 'changemechangeme', 'changeme1234567',
  'iloveyou1234567', 'footballfootball', 'baseballbaseball', 'monkeymonkeymonkey', 'dragondragondragon', 'sunshinesunshine',
  'princessprincess', 'superman1234567', 'trustno1trustno1', 'passw0rdpassw0rd', 'p@ssw0rdp@ssw0rd', 'password1password1',
  'zinfluence12345', 'zinfluencezinfluence', 'sadasadasadasada', 'sada123456789012', 'dubaidubaidubai1', 'dubai12345678901',
  'emirates1234567', 'marketplace1234', 'creatormarketplace', 'influencer123456', 'influencerinfluencer',
]);

const SEQUENCES = ['abcdefghijklmnopqrstuvwxyz', 'qwertyuiopasdfghjklzxcvbnm', '01234567890123456789', '98765432109876543210'];

export interface PasswordContext {
  email?: string;
  fullName?: string;
}

/** Returns why a password is refused, or null when it is acceptable. */
export function weakPasswordReason(password: string, who: PasswordContext = {}): string | null {
  const lower = password.toLowerCase();
  const squashed = lower.replace(/[^a-z0-9]/g, '');
  if (COMMON.has(lower) || COMMON.has(squashed)) return 'This password is too common. Choose something only you would think of.';
  if (new Set(lower).size <= 3) return 'This password repeats the same few characters. Choose something only you would think of.';
  // A run copied from the keyboard or the alphabet is easy to guess.
  for (const seq of SEQUENCES) {
    for (let i = 0; i + 10 <= seq.length; i++) {
      if (lower.includes(seq.slice(i, i + 10))) return 'This password contains a keyboard or number sequence. Choose something only you would think of.';
    }
  }
  const local = who.email?.split('@')[0]?.toLowerCase().replace(/[^a-z0-9]/g, '') ?? '';
  if (local.length >= 4 && squashed.includes(local)) return 'This password contains your email address. Choose something only you would think of.';
  for (const part of (who.fullName ?? '').toLowerCase().split(/\s+/)) {
    const clean = part.replace(/[^a-z0-9]/g, '');
    if (clean.length >= 4 && squashed.includes(clean)) return 'This password contains your name. Choose something only you would think of.';
  }
  return null;
}

/**
 * Asks the Have I Been Pwned range service whether the password appears in breach data. Only the
 * first five characters of the SHA-1 hash leave the server, so the password is never shared. If the
 * service cannot be reached the check passes: sign-up must not depend on a third party being up.
 */
export async function isBreachedPassword(password: string, fetchFn: typeof fetch = fetch): Promise<boolean> {
  try {
    const hash = createHash('sha1').update(password).digest('hex').toUpperCase();
    const res = await fetchFn(`https://api.pwnedpasswords.com/range/${hash.slice(0, 5)}`, {
      headers: { 'add-padding': 'true', 'user-agent': 'zinfluence-password-check' },
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) return false;
    const suffix = hash.slice(5);
    for (const line of (await res.text()).split('\n')) {
      const [s, count] = line.trim().split(':');
      if (s === suffix && Number(count) > 0) return true;
    }
    return false;
  } catch {
    return false;
  }
}

export async function assertAcceptablePassword(password: string, who: PasswordContext, opts: { breachCheck: boolean; fetchFn?: typeof fetch }): Promise<void> {
  const reason = weakPasswordReason(password, who);
  if (reason) throw new AppError(400, 'PASSWORD_WEAK', reason, { password: reason });
  if (opts.breachCheck && (await isBreachedPassword(password, opts.fetchFn))) {
    const msg = 'This password appeared in a public data breach. Choose a different one.';
    throw new AppError(400, 'PASSWORD_BREACHED', msg, { password: msg });
  }
}
