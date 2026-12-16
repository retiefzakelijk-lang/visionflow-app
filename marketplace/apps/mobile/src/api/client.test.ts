import { describe, expect, it, vi } from 'vitest';
import { buildUrl, createApiClient, type TokenPair, type TokenStore } from './client';
import { ApiError } from './errors';

function memoryTokens(initial: TokenPair): TokenStore & { pair: TokenPair } {
  const store = {
    pair: { ...initial },
    get: () => store.pair,
    set: async (s: { accessToken: string; refreshToken: string }) => {
      store.pair = { accessToken: s.accessToken, refreshToken: s.refreshToken };
    },
    clear: async () => {
      store.pair = { accessToken: null, refreshToken: null };
    },
  };
  return store;
}

const json = (status: number, body: unknown) => new Response(body === null ? null : JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('buildUrl', () => {
  it('joins paths and drops empty query values', () => {
    expect(buildUrl('http://x:4000/', '/v1/creators', { q: 'cafe', platform: undefined, page: 2, empty: '' })).toBe('http://x:4000/v1/creators?q=cafe&page=2');
  });
});

describe('createApiClient', () => {
  it('sends the bearer token', async () => {
    const fetchImpl = vi.fn(async (_url: string, _init?: RequestInit) => json(200, { ok: true }));
    const api = createApiClient({ baseUrl: 'http://api', tokens: memoryTokens({ accessToken: 'a1', refreshToken: 'r1' }), fetchImpl });
    await api.get('/v1/me');
    const init = fetchImpl.mock.calls[0]![1]!;
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer a1');
  });

  it('refreshes once on 401 and retries with the new token', async () => {
    const tokens = memoryTokens({ accessToken: 'old', refreshToken: 'r1' });
    const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith('/v1/auth/refresh')) return json(200, { accessToken: 'new', refreshToken: 'r2', accessTokenExpiresAt: '', user: {} });
      const auth = (init?.headers as Record<string, string>).authorization;
      return auth === 'Bearer new' ? json(200, { id: 1 }) : json(401, { error: { code: 'UNAUTHORIZED', message: 'expired' } });
    });
    const api = createApiClient({ baseUrl: 'http://api', tokens, fetchImpl });
    await expect(api.get('/v1/me')).resolves.toEqual({ id: 1 });
    expect(tokens.pair).toEqual({ accessToken: 'new', refreshToken: 'r2' });
  });

  it('shares one refresh between concurrent 401s (rotated tokens must not be reused)', async () => {
    const tokens = memoryTokens({ accessToken: 'old', refreshToken: 'r1' });
    let refreshCalls = 0;
    const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith('/v1/auth/refresh')) {
        refreshCalls++;
        await new Promise((r) => setTimeout(r, 5));
        return json(200, { accessToken: 'new', refreshToken: 'r2', accessTokenExpiresAt: '', user: {} });
      }
      const auth = (init?.headers as Record<string, string>).authorization;
      return auth === 'Bearer new' ? json(200, {}) : json(401, { error: { code: 'UNAUTHORIZED', message: 'expired' } });
    });
    const api = createApiClient({ baseUrl: 'http://api', tokens, fetchImpl });
    await Promise.all([api.get('/a'), api.get('/b'), api.get('/c')]);
    expect(refreshCalls).toBe(1);
  });

  it('clears the session once when refresh is rejected', async () => {
    const tokens = memoryTokens({ accessToken: 'old', refreshToken: 'r1' });
    const onSessionExpired = vi.fn();
    const fetchImpl = vi.fn(async (url: string) =>
      url.endsWith('/v1/auth/refresh') ? json(401, { error: { code: 'INVALID_REFRESH', message: 'no' } }) : json(401, { error: { code: 'UNAUTHORIZED', message: 'expired' } }),
    );
    const api = createApiClient({ baseUrl: 'http://api', tokens, fetchImpl, onSessionExpired });
    await expect(api.get('/v1/me')).rejects.toBeInstanceOf(ApiError);
    expect(tokens.pair).toEqual({ accessToken: null, refreshToken: null });
    expect(onSessionExpired).toHaveBeenCalledTimes(1);
  });

  it('maps API error bodies to ApiError with field errors', async () => {
    const fetchImpl = vi.fn(async () => json(409, { error: { code: 'QUOTE_CHANGED', message: 'The total changed', fields: { expectedTotal: 'Stale' } } }));
    const api = createApiClient({ baseUrl: 'http://api', tokens: memoryTokens({ accessToken: 'a', refreshToken: 'r' }), fetchImpl });
    const err = (await api.post('/v1/deals/x/checkout', {}).catch((e: unknown) => e)) as ApiError;
    expect(err.status).toBe(409);
    expect(err.code).toBe('QUOTE_CHANGED');
    expect(err.fields.expectedTotal).toBe('Stale');
  });

  it('turns fetch failures into a network error', async () => {
    const fetchImpl = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    });
    const api = createApiClient({ baseUrl: 'http://api', tokens: memoryTokens({ accessToken: null, refreshToken: null }), fetchImpl });
    const err = (await api.get('/v1/config').catch((e: unknown) => e)) as ApiError;
    expect(err.isNetwork).toBe(true);
  });
});
