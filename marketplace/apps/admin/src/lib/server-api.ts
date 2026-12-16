/**
 * Server-only fetch helpers for server components. Tokens never leave the server: they are read
 * from httpOnly cookies and attached as a Bearer header here. Token refresh happens in
 * middleware (before rendering) and in the proxy route handler, which are the only places that
 * can write cookies.
 */
import { cache } from 'react';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import type { PublicConfigDTO } from '@cm/shared';
import { ACCESS_COOKIE, API_URL } from './config';
import type { ApiError, ApiResult, Staff } from './types';

async function rawFetch(path: string, init: RequestInit = {}): Promise<{ status: number; body: unknown } | null> {
  const token = (await cookies()).get(ACCESS_COOKIE)?.value;
  if (!token) return { status: 401, body: null };
  try {
    const res = await fetch(`${API_URL}${path}`, {
      ...init,
      headers: { ...(init.headers ?? {}), authorization: `Bearer ${token}`, accept: 'application/json' },
      cache: 'no-store',
    });
    const text = await res.text();
    let body: unknown = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = null;
    }
    return { status: res.status, body };
  } catch {
    return null;
  }
}

/**
 * GET an API path for rendering. Session problems redirect to sign-in; every other failure is
 * returned so the page can show an error, permission-denied or not-found state.
 */
export async function apiGet<T>(path: string): Promise<ApiResult<T>> {
  const r = await rawFetch(path);
  if (!r) {
    return { ok: false, status: 0, error: { code: 'NETWORK', message: 'The console could not reach the API. Check that the API server is running and try again.' } };
  }
  if (r.status >= 200 && r.status < 300) return { ok: true, data: r.body as T };
  const error: ApiError = (r.body as { error?: ApiError } | null)?.error ?? {
    code: `HTTP_${r.status}`,
    message: 'The API returned an unexpected response.',
  };
  if (r.status === 401) redirect('/api/auth/expired?reason=expired');
  if (error.code === 'MFA_REQUIRED') redirect('/api/auth/expired?reason=mfa');
  return { ok: false, status: r.status, error };
}

/** Public, unauthenticated platform config (brand colours, payment mode). */
export async function getPublicConfig(): Promise<PublicConfigDTO | null> {
  try {
    const res = await fetch(`${API_URL}/v1/config`, { next: { revalidate: 60 } });
    return res.ok ? ((await res.json()) as PublicConfigDTO) : null;
  } catch {
    return null;
  }
}

/** The signed-in staff member, fetched once per request (layout and pages share it). */
export const getStaff = cache(() => apiGet<Staff>('/v1/admin/whoami'));
