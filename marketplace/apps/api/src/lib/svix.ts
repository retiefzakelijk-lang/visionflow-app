import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Checks a webhook signed the Svix way, which is what Resend uses. The signed text is
 * "<id>.<timestamp>.<raw body>", signed with HMAC-SHA256 under the secret (the part after "whsec_" is
 * base64). A message older or newer than five minutes is refused, so a captured message cannot be replayed later.
 */
export function verifySvix(secret: string, headers: { id?: string; timestamp?: string; signature?: string }, rawBody: string, nowMs = Date.now()): boolean {
  if (!headers.id || !headers.timestamp || !headers.signature) return false;
  const ts = Number(headers.timestamp);
  if (!Number.isFinite(ts) || Math.abs(nowMs / 1000 - ts) > 300) return false;
  const key = Buffer.from(secret.startsWith('whsec_') ? secret.slice(6) : secret, 'base64');
  const expected = createHmac('sha256', key).update(`${headers.id}.${headers.timestamp}.${rawBody}`).digest();
  for (const part of headers.signature.split(' ')) {
    const [version, sig] = part.split(',');
    if (version !== 'v1' || !sig) continue;
    const given = Buffer.from(sig, 'base64');
    if (given.length === expected.length && timingSafeEqual(given, expected)) return true;
  }
  return false;
}

/**
 * Same check, but accepts the current secret and, during a rotation, the previous one. Both are always tried so the
 * time taken does not show which one matched.
 */
export function verifySvixAny(secrets: Array<string | undefined>, headers: { id?: string; timestamp?: string; signature?: string }, rawBody: string, nowMs = Date.now()): boolean {
  let ok = false;
  for (const s of secrets) if (s && verifySvix(s, headers, rawBody, nowMs)) ok = true;
  return ok;
}
