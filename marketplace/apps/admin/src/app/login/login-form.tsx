'use client';
import { Loader2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useRef, useState, type FormEvent } from 'react';

type Fields = Partial<Record<'email' | 'password' | 'totp', string>>;

export function LoginForm({ next }: { next: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Fields>({});
  const codeRef = useRef<HTMLInputElement>(null);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const payload = { email: String(form.get('email') ?? ''), password: String(form.get('password') ?? ''), totp: String(form.get('totp') ?? '').replace(/\s/g, '') };
    const local: Fields = {};
    if (!payload.email) local.email = 'Enter your work email';
    if (!payload.password) local.password = 'Enter your password';
    if (!/^\d{6}$/.test(payload.totp)) local.totp = 'Enter the 6-digit code from your authenticator app';
    if (Object.keys(local).length) {
      setFields(local);
      setError(null);
      return;
    }
    setPending(true);
    setError(null);
    setFields({});
    try {
      const res = await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) });
      const body = (await res.json().catch(() => null)) as { ok?: boolean; error?: { code: string; message: string; fields?: Fields } } | null;
      if (!res.ok || !body?.ok) {
        const err = body?.error ?? { code: 'UNKNOWN', message: 'Sign-in failed. Try again.' };
        setFields(err.fields ?? {});
        setError(err.message);
        if (err.fields?.totp && codeRef.current) {
          codeRef.current.value = '';
          codeRef.current.focus();
        }
        setPending(false);
        return;
      }
      router.replace(next);
      router.refresh();
    } catch {
      setError('Connection problem. Check your network and try again.');
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="mt-6 space-y-4">
      <div>
        <label htmlFor="email" className="field-label">Work email</label>
        <input id="email" name="email" type="email" autoComplete="username" className="input h-10" aria-invalid={!!fields.email} aria-describedby={fields.email ? 'email-err' : undefined} autoFocus />
        {fields.email && <p id="email-err" className="field-error">{fields.email}</p>}
      </div>
      <div>
        <label htmlFor="password" className="field-label">Password</label>
        <input id="password" name="password" type="password" autoComplete="current-password" className="input h-10" aria-invalid={!!fields.password} aria-describedby={fields.password ? 'password-err' : undefined} />
        {fields.password && <p id="password-err" className="field-error">{fields.password}</p>}
      </div>
      <div>
        <label htmlFor="totp" className="field-label">Authenticator code</label>
        <input
          ref={codeRef}
          id="totp"
          name="totp"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="\d{6}"
          maxLength={6}
          placeholder="6 digits"
          className="input h-10 font-mono tracking-[0.3em]"
          aria-invalid={!!fields.totp}
          aria-describedby={fields.totp ? 'totp-err' : 'totp-hint'}
        />
        {fields.totp ? <p id="totp-err" className="field-error">{fields.totp}</p> : <p id="totp-hint" className="field-hint">Codes change every 30 seconds.</p>}
      </div>
      {error && !Object.keys(fields).length && (
        <div role="alert" className="rounded-[10px] border border-[#efcfcf] bg-danger-bg px-3 py-2 text-[13px] text-danger">
          {error}
        </div>
      )}
      <button type="submit" className="btn btn-primary h-10 w-full" disabled={pending}>
        {pending && <Loader2 aria-hidden className="size-4 animate-spin" />}
        {pending ? 'Signing in' : 'Sign in'}
      </button>
    </form>
  );
}
