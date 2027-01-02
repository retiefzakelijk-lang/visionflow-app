'use client';
/**
 * Browser-side API calls go through the same-origin proxy route (/api/proxy/...), which attaches
 * the session from httpOnly cookies. The browser never sees an access or refresh token.
 */
import { supportReference } from '@cm/shared';
import type { ApiError, ApiResult } from './types';

export async function callApi<T = unknown>(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown): Promise<ApiResult<T>> {
  let res: Response;
  try {
    res = await fetch(`/api/proxy${path}`, {
      method,
      headers: body === undefined ? undefined : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'same-origin',
      cache: 'no-store',
    });
  } catch {
    return { ok: false, status: 0, error: { code: 'NETWORK', message: 'Connection problem. Check your network and try again.' } };
  }
  const text = await res.text();
  let parsed: unknown = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = null;
  }
  if (res.ok) return { ok: true, data: parsed as T };
  const error: ApiError = (parsed as { error?: ApiError } | null)?.error ?? { code: `HTTP_${res.status}`, message: 'Something went wrong. Try again.' };
  if (res.status === 401) {
    window.location.assign('/api/auth/expired?reason=expired');
  } else if (error.code === 'MFA_REQUIRED') {
    window.location.assign('/api/auth/expired?reason=mfa');
  }
  return { ok: false, status: res.status, error };
}

/** Human message for an API error, with a clearer line for missing permissions. */
export function errorMessage(error: ApiError): string {
  if (error.code === 'PERMISSION_DENIED') return `You don't have permission for this action. ${error.message}.`;
  const ref = supportReference(error.code, error.requestId);
  return ref ? `${error.message} Reference: ${ref}.` : error.message;
}
