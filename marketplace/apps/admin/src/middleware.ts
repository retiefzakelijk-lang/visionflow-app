/**
 * Session guard for every console page. Unauthenticated visitors go to sign-in. An expired
 * access token is refreshed here (the only render-time place that can rewrite cookies) and the
 * new cookie is forwarded to the page render in the same request.
 *
 * Note: the API's refresh endpoint never issues an MFA session, so for staff a refreshed session
 * will be refused with MFA_REQUIRED and the page sends the user back to sign-in.
 */
import { NextResponse, type NextRequest } from 'next/server';
import { ACCESS_COOKIE, REFRESH_COOKIE } from './lib/config';
import { clearedCookies, isExpiring, refreshSession, sessionCookies } from './lib/tokens';

export async function middleware(req: NextRequest) {
  const access = req.cookies.get(ACCESS_COOKIE)?.value;
  const refresh = req.cookies.get(REFRESH_COOKIE)?.value;

  const toLogin = (reason?: string) => {
    const url = req.nextUrl.clone();
    url.pathname = '/login';
    url.search = '';
    if (reason) url.searchParams.set('reason', reason);
    const next = req.nextUrl.pathname + req.nextUrl.search;
    if (next !== '/') url.searchParams.set('next', next);
    const res = NextResponse.redirect(url);
    for (const c of clearedCookies()) res.cookies.set(c.name, c.value, c.options);
    return res;
  };

  if (!access && !refresh) return toLogin();
  if (access && !isExpiring(access)) return NextResponse.next();
  if (!refresh) return toLogin('expired');

  const result = await refreshSession(refresh);
  if (!result.ok) return toLogin('expired');

  const writes = sessionCookies(result.session);
  for (const c of writes) req.cookies.set(c.name, c.value);
  const res = NextResponse.next({ request: { headers: req.headers } });
  for (const c of writes) res.cookies.set(c.name, c.value, c.options);
  return res;
}

export const config = {
  // Everything except sign-in, auth/proxy route handlers and static assets.
  matcher: ['/((?!login|api/|_next/static|_next/image|favicon.ico|icon.svg).*)'],
};
