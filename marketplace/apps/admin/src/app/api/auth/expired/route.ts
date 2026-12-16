import { NextResponse, type NextRequest } from 'next/server';
import { clearedCookies } from '@/lib/tokens';

export const dynamic = 'force-dynamic';

const REASONS = new Set(['expired', 'mfa', 'signin']);

/** Clears the local session cookies and sends the user to sign-in with an explanation. */
export async function GET(req: NextRequest) {
  const reason = req.nextUrl.searchParams.get('reason') ?? 'expired';
  const url = req.nextUrl.clone();
  url.pathname = '/login';
  url.search = '';
  url.searchParams.set('reason', REASONS.has(reason) ? reason : 'expired');
  const res = NextResponse.redirect(url, 303);
  for (const c of clearedCookies()) res.cookies.set(c.name, c.value, c.options);
  return res;
}
