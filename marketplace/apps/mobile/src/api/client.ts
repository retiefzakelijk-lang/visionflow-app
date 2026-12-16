/**
 * Fetch wrapper for the Creator Marketplace API.
 * - Adds the bearer access token.
 * - On 401, refreshes ONCE via POST /v1/auth/refresh (single-flight, because refresh tokens
 *   rotate and re-using a rotated token revokes the whole session family), then retries.
 * - If the refresh fails, clears tokens and calls `onSessionExpired`.
 * Pure TypeScript (no React Native imports) so it can be unit tested.
 */
import type { AuthSession } from '@cm/shared';
import { ApiError, networkError, toApiError } from './errors';

export interface TokenPair {
  accessToken: string | null;
  refreshToken: string | null;
}

export interface TokenStore {
  get(): TokenPair;
  set(session: Pick<AuthSession, 'accessToken' | 'refreshToken'>): Promise<void>;
  clear(): Promise<void>;
}

export interface RequestOptions {
  body?: unknown;
  query?: Record<string, string | number | boolean | null | undefined>;
  /** Send without Authorization and skip refresh handling. */
  anonymous?: boolean;
  signal?: AbortSignal;
}

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export interface ApiClientOptions {
  baseUrl: string;
  tokens: TokenStore;
  fetchImpl?: FetchLike;
  onSessionExpired?: () => void;
  onSessionRefreshed?: (session: AuthSession) => void;
}

export function buildUrl(baseUrl: string, path: string, query?: RequestOptions['query']): string {
  const base = baseUrl.replace(/\/+$/, '');
  const p = path.startsWith('/') ? path : `/${path}`;
  const qs = query
    ? Object.entries(query)
        .filter(([, v]) => v !== undefined && v !== null && v !== '')
        .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
        .join('&')
    : '';
  return `${base}${p}${qs ? `?${qs}` : ''}`;
}

async function parseBody(res: Response): Promise<unknown> {
  if (res.status === 204) return null;
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

export function createApiClient(opts: ApiClientOptions) {
  const doFetch: FetchLike = opts.fetchImpl ?? ((input, init) => fetch(input, init));
  let refreshing: Promise<boolean> | null = null;

  async function raw(method: string, path: string, o: RequestOptions, token: string | null) {
    const headers: Record<string, string> = { accept: 'application/json' };
    if (o.body !== undefined) headers['content-type'] = 'application/json';
    if (token) headers.authorization = `Bearer ${token}`;
    try {
      return await doFetch(buildUrl(opts.baseUrl, path, o.query), {
        method,
        headers,
        body: o.body !== undefined ? JSON.stringify(o.body) : undefined,
        signal: o.signal,
      });
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') throw err;
      throw networkError();
    }
  }

  /** Single-flight refresh. Resolves true when new tokens were stored. */
  function refresh(): Promise<boolean> {
    if (refreshing) return refreshing;
    refreshing = (async () => {
      const { refreshToken } = opts.tokens.get();
      if (!refreshToken) return false;
      let res: Response;
      try {
        res = await raw('POST', '/v1/auth/refresh', { body: { refreshToken } }, null);
      } catch {
        // Network failure: keep tokens (the user may be offline), report failure for this call.
        throw networkError();
      }
      if (!res.ok) return false;
      const session = (await parseBody(res)) as AuthSession;
      await opts.tokens.set(session);
      opts.onSessionRefreshed?.(session);
      return true;
    })().finally(() => {
      refreshing = null;
    });
    return refreshing;
  }

  async function request<T>(method: string, path: string, o: RequestOptions = {}): Promise<T> {
    const token = o.anonymous ? null : opts.tokens.get().accessToken;
    let res = await raw(method, path, o, token);
    let expired = false;
    if (res.status === 401 && !o.anonymous && opts.tokens.get().refreshToken) {
      const ok = await refresh();
      if (ok) {
        res = await raw(method, path, o, opts.tokens.get().accessToken);
      } else {
        expired = true;
        await opts.tokens.clear();
        opts.onSessionExpired?.();
      }
    }
    const body = await parseBody(res);
    if (!res.ok) {
      const err = toApiError(res.status, body);
      if (res.status === 401 && !o.anonymous && !expired && token) {
        await opts.tokens.clear();
        opts.onSessionExpired?.();
      }
      throw err;
    }
    return body as T;
  }

  return {
    request,
    refresh,
    get: <T>(path: string, o?: Omit<RequestOptions, 'body'>) => request<T>('GET', path, o),
    post: <T>(path: string, body?: unknown, o?: RequestOptions) => request<T>('POST', path, { ...o, body: body ?? {} }),
    put: <T>(path: string, body?: unknown, o?: RequestOptions) => request<T>('PUT', path, { ...o, body: body ?? {} }),
    del: <T>(path: string, o?: RequestOptions) => request<T>('DELETE', path, o),
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;
export { ApiError };
