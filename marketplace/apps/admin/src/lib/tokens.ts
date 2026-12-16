/**
 * Token helpers shared by middleware (edge runtime) and route handlers (node runtime).
 * No Node-only APIs here.
 */
import type { AuthSession } from '@cm/shared';
import { ACCESS_COOKIE, API_URL, REFRESH_COOKIE, REFRESH_COOKIE_MAX_AGE_SECONDS, sessionCookieOptions, type CookieOptions } from './config';

/** Reads the `exp` claim without verifying the signature (the API verifies every request). */
export function accessTokenExpiry(token: string): number | null {
  const part = token.split('.')[1];
  if (!part) return null;
  try {
    const json = atob(part.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(part.length / 4) * 4, '='));
    const exp = (JSON.parse(json) as { exp?: unknown }).exp;
    return typeof exp === 'number' ? exp * 1000 : null;
  } catch {
    return null;
  }
}

export function isExpiring(token: string, skewMs = 20_000): boolean {
  const exp = accessTokenExpiry(token);
  return exp === null || exp - skewMs <= Date.now();
}

export type RefreshResult = { ok: true; session: AuthSession } | { ok: false; status: number };

/**
 * Refresh tokens rotate and a reused token revokes the whole family, so concurrent refreshes
 * with the same token must share one request. Results are kept briefly for late arrivals.
 */
const inflight = new Map<string, { at: number; promise: Promise<RefreshResult> }>();

export function refreshSession(refreshToken: string): Promise<RefreshResult> {
  const now = Date.now();
  for (const [k, v] of inflight) if (now - v.at > 15_000) inflight.delete(k);
  const existing = inflight.get(refreshToken);
  if (existing) return existing.promise;
  const promise = (async (): Promise<RefreshResult> => {
    try {
      const res = await fetch(`${API_URL}/v1/auth/refresh`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
        cache: 'no-store',
      });
      if (!res.ok) return { ok: false, status: res.status };
      return { ok: true, session: (await res.json()) as AuthSession };
    } catch {
      return { ok: false, status: 0 };
    }
  })();
  inflight.set(refreshToken, { at: now, promise });
  return promise;
}

export interface CookieWrite {
  name: string;
  value: string;
  options: CookieOptions;
}

export function sessionCookies(session: Pick<AuthSession, 'accessToken' | 'refreshToken' | 'accessTokenExpiresAt'>): CookieWrite[] {
  const accessTtl = (new Date(session.accessTokenExpiresAt).getTime() - Date.now()) / 1000;
  return [
    { name: ACCESS_COOKIE, value: session.accessToken, options: sessionCookieOptions(Math.max(accessTtl, 60)) },
    { name: REFRESH_COOKIE, value: session.refreshToken, options: sessionCookieOptions(REFRESH_COOKIE_MAX_AGE_SECONDS) },
  ];
}

export function clearedCookies(): CookieWrite[] {
  return [
    { name: ACCESS_COOKIE, value: '', options: sessionCookieOptions(0) },
    { name: REFRESH_COOKIE, value: '', options: sessionCookieOptions(0) },
  ];
}

/** Same-origin check for state-changing requests (defence in depth on top of SameSite=strict). */
export function isSameOrigin(req: Request): boolean {
  const origin = req.headers.get('origin');
  if (!origin) return false;
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host');
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}
