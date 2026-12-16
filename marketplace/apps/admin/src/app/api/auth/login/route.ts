import { NextResponse } from 'next/server';
import type { AuthSession } from '@cm/shared';
import { API_URL } from '@/lib/config';
import { isSameOrigin, sessionCookies } from '@/lib/tokens';

export const dynamic = 'force-dynamic';

function fail(status: number, code: string, message: string, fields?: Record<string, string>) {
  return NextResponse.json({ error: { code, message, fields } }, { status });
}

export async function POST(req: Request) {
  if (!isSameOrigin(req)) return fail(403, 'BAD_ORIGIN', 'This request did not come from the console.');
  let input: { email?: unknown; password?: unknown; totp?: unknown };
  try {
    input = (await req.json()) as typeof input;
  } catch {
    return fail(400, 'BAD_REQUEST', 'Enter your email, password and authenticator code.');
  }
  const email = typeof input.email === 'string' ? input.email.trim() : '';
  const password = typeof input.password === 'string' ? input.password : '';
  const totp = typeof input.totp === 'string' ? input.totp.replace(/\s/g, '') : '';
  const fields: Record<string, string> = {};
  if (!email) fields.email = 'Enter your work email';
  if (!password) fields.password = 'Enter your password';
  if (totp && !/^\d{6}$/.test(totp)) fields.totp = 'Enter the 6-digit code';
  if (Object.keys(fields).length) return fail(400, 'VALIDATION_FAILED', 'Check the highlighted fields.', fields);

  let res: Response;
  try {
    res = await fetch(`${API_URL}/v1/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'user-agent': req.headers.get('user-agent') ?? 'cm-admin' },
      body: JSON.stringify({ email, password, ...(totp ? { totp } : {}) }),
      cache: 'no-store',
    });
  } catch {
    return fail(502, 'NETWORK', 'The console could not reach the API. Try again in a moment.');
  }
  const body = (await res.json().catch(() => null)) as (AuthSession & { error?: { code: string; message: string; fields?: Record<string, string> } }) | null;
  if (!res.ok || !body || body.error) {
    const err = body?.error ?? { code: `HTTP_${res.status}`, message: 'Sign-in failed. Try again.' };
    const mapped = { ...(err.fields ?? {}) };
    if (err.code === 'MFA_CODE_REQUIRED' || err.code === 'MFA_CODE_INVALID') mapped.totp = err.message;
    return fail(res.status || 500, err.code, err.message, Object.keys(mapped).length ? mapped : undefined);
  }

  if (body.user.role !== 'admin' && body.user.role !== 'support') {
    // Not a staff account: revoke the session we were just given and refuse.
    await fetch(`${API_URL}/v1/auth/logout`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ refreshToken: body.refreshToken }),
    }).catch(() => undefined);
    return fail(403, 'NOT_STAFF', 'This console is for Creator Marketplace staff accounts only.');
  }

  const out = NextResponse.json({ ok: true, fullName: body.user.fullName, mfaEnabled: body.user.mfaEnabled });
  for (const c of sessionCookies(body)) out.cookies.set(c.name, c.value, c.options);
  return out;
}
