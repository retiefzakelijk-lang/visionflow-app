import { NextResponse, type NextRequest } from 'next/server';
import { API_URL, REFRESH_COOKIE } from '@/lib/config';
import { clearedCookies, isSameOrigin } from '@/lib/tokens';

export const dynamic = 'force-dynamic';

/** Form POST from the sidebar. Revokes the refresh token at the API, clears cookies, redirects. */
export async function POST(req: NextRequest) {
  if (!isSameOrigin(req)) return NextResponse.json({ error: { code: 'BAD_ORIGIN', message: 'Invalid origin' } }, { status: 403 });
  const refreshToken = req.cookies.get(REFRESH_COOKIE)?.value;
  if (refreshToken) {
    await fetch(`${API_URL}/v1/auth/logout`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
      cache: 'no-store',
    }).catch(() => undefined);
  }
  const url = req.nextUrl.clone();
  url.pathname = '/login';
  url.search = '?reason=signed_out';
  const res = NextResponse.redirect(url, 303);
  for (const c of clearedCookies()) res.cookies.set(c.name, c.value, c.options);
  return res;
}
