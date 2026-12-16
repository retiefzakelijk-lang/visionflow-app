/**
 * Image pass-through for signed API storage URLs. The API serves files with
 * Cross-Origin-Resource-Policy: same-origin, so the console cannot embed them directly.
 * Only signed /v1/storage/get/ URLs on the configured API origin are fetched, and only for a
 * signed-in console session; the signature and expiry are still enforced by the API.
 */
import { NextResponse, type NextRequest } from 'next/server';
import { ACCESS_COOKIE, API_URL } from '@/lib/config';

export const dynamic = 'force-dynamic';

const ALLOWED_TYPES = /^image\/(png|jpeg|webp|gif|heic)$/;

export async function GET(req: NextRequest) {
  if (!req.cookies.get(ACCESS_COOKIE)?.value) return new NextResponse(null, { status: 401 });
  const src = req.nextUrl.searchParams.get('src') ?? '';
  let url: URL;
  try {
    url = new URL(src);
  } catch {
    return new NextResponse(null, { status: 400 });
  }
  const api = new URL(API_URL);
  if (url.origin !== api.origin || !url.pathname.startsWith('/v1/storage/get/')) return new NextResponse(null, { status: 400 });
  try {
    const upstream = await fetch(url, { cache: 'no-store' });
    const type = upstream.headers.get('content-type') ?? '';
    if (!upstream.ok || !ALLOWED_TYPES.test(type)) return new NextResponse(null, { status: upstream.ok ? 415 : upstream.status });
    return new NextResponse(upstream.body, {
      status: 200,
      headers: { 'content-type': type, 'cache-control': 'private, max-age=300', 'x-content-type-options': 'nosniff' },
    });
  } catch {
    return new NextResponse(null, { status: 502 });
  }
}
