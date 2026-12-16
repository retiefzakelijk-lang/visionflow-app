/**
 * Same-origin proxy for client-side mutations and lookups. Attaches the Bearer token from the
 * httpOnly cookie, refreshes once on 401 (rotating cookies), and passes the API's JSON through.
 * Only admin endpoints and /v1/me are reachable through it.
 */
import { NextResponse, type NextRequest } from 'next/server';
import { ACCESS_COOKIE, API_URL, REFRESH_COOKIE } from '@/lib/config';
import { clearedCookies, isSameOrigin, refreshSession, sessionCookies, type CookieWrite } from '@/lib/tokens';

export const dynamic = 'force-dynamic';

const ALLOWED = /^v1\/(admin\/[A-Za-z0-9/_.-]+|me)$/;

function errorJson(status: number, code: string, message: string, cookies: CookieWrite[] = []) {
  const res = NextResponse.json({ error: { code, message } }, { status });
  for (const c of cookies) res.cookies.set(c.name, c.value, c.options);
  return res;
}

async function handle(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params;
  const joined = path.join('/');
  if (!ALLOWED.test(joined) || joined.includes('..')) return errorJson(404, 'NOT_FOUND', 'Unknown console endpoint');
  if (req.method !== 'GET' && !isSameOrigin(req)) return errorJson(403, 'BAD_ORIGIN', 'This request did not come from the console.');

  const body = req.method === 'GET' || req.method === 'HEAD' ? undefined : await req.text();
  const target = `${API_URL}/${joined}${req.nextUrl.search}`;
  const send = (token: string | undefined) =>
    fetch(target, {
      method: req.method,
      headers: {
        accept: 'application/json',
        ...(body ? { 'content-type': 'application/json' } : {}),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: body || undefined,
      cache: 'no-store',
    });

  let access = req.cookies.get(ACCESS_COOKIE)?.value;
  const refresh = req.cookies.get(REFRESH_COOKIE)?.value;
  let rotated: CookieWrite[] = [];

  try {
    let upstream = access ? await send(access) : null;
    if ((!upstream || upstream.status === 401) && refresh) {
      const r = await refreshSession(refresh);
      if (!r.ok) return errorJson(401, 'UNAUTHENTICATED', 'Your session has expired. Sign in again.', clearedCookies());
      rotated = sessionCookies(r.session);
      access = r.session.accessToken;
      upstream = await send(access);
    }
    if (!upstream) return errorJson(401, 'UNAUTHENTICATED', 'Sign in to continue.', clearedCookies());
    const text = await upstream.text();
    const res = new NextResponse(upstream.status === 204 ? null : text, {
      status: upstream.status,
      headers: { 'content-type': upstream.headers.get('content-type') ?? 'application/json', 'cache-control': 'no-store' },
    });
    for (const c of upstream.status === 401 ? clearedCookies() : rotated) res.cookies.set(c.name, c.value, c.options);
    return res;
  } catch {
    return errorJson(502, 'NETWORK', 'The console could not reach the API. Try again in a moment.', rotated);
  }
}

export { handle as GET, handle as POST, handle as PUT, handle as DELETE };
