/**
 * Passwords that are too easy to guess. NIST SP 800-63B-4 section 3.1.1.2 says a verifier must
 * compare new passwords with a list of commonly used, expected or compromised values.
 * This is a short built-in floor: the most used choices, words tied to this service, and trivial
 * patterns. It is not a full breached-password list (see docs/SECURITY_LOG.md).
 */
const BASE_WORDS = new Set([
  'password', 'passwort', 'qwerty', 'qwertyuiop', 'asdfghjkl', 'zxcvbnm', 'letmein', 'welcome', 'iloveyou',
  'admin', 'administrator', 'changeme', 'trustno', 'monkey', 'dragon', 'football', 'baseball', 'superman',
  'princess', 'sunshine', 'whatever', 'masterkey', 'shadow', 'master', 'login', 'default', 'test', 'testtest',
  'guest', 'abcdefg', 'abcdefgh', 'dubai', 'uae', 'emirates', 'abudhabi', 'zinfluence', 'sada', 'sadaapp',
  'influencer', 'marketplace', 'creator', 'business',
]);
const EXACT = new Set(['1q2w3e4r5t', '1qaz2wsx3edc', '1q2w3e4r', 'qazwsxedc', 'abc123456', 'abcd1234', 'abcd12345']);

const LEET: Record<string, string> = { '@': 'a', $: 's', '!': 'i', '0': 'o', '3': 'e', '4': 'a', '5': 's', '7': 't' };

/** Letters and digits only, lowercase. */
function plain(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '');
}
/** Drop digits and symbols added at the end. */
function trimTail(value: string): string {
  return value.toLowerCase().replace(/[\d!@#$%^&*.\s_-]+$/, '');
}
/** Swap common look-alike characters back to letters, then drop the tail: "P@ssw0rd2026!" -> "password". */
function stem(value: string): string {
  return trimTail(value)
    .replace(/[@$!03457]/g, (c) => LEET[c] ?? c)
    .replace(/[^a-z0-9]/g, '');
}
function isRepetitive(p: string): boolean {
  for (let size = 1; size <= 4; size++) {
    if (p.length >= size * 3 && p.slice(0, size).repeat(Math.ceil(p.length / size)).slice(0, p.length) === p) return true;
  }
  return false;
}
/** A straight run such as 1234567890 or abcdefghijk. */
function isSequential(p: string): boolean {
  if (p.length < 8) return false;
  let up = 0;
  let down = 0;
  for (let i = 1; i < p.length; i++) {
    const d = p.charCodeAt(i) - p.charCodeAt(i - 1);
    if (d === 1) up++;
    if (d === -1) down++;
  }
  return up >= p.length - 2 || down >= p.length - 2;
}

/** True when the password is a common choice, a word from the list with digits or look-alikes added, or a trivial pattern. */
export function isCommonPassword(password: string): boolean {
  const p = plain(password);
  if (EXACT.has(p)) return true;
  if (BASE_WORDS.has(stem(password))) return true;
  const head = plain(trimTail(password));
  return isRepetitive(p) || isSequential(p) || (head.length >= 6 && isRepetitive(head));
}
