import type { Metadata } from 'next';
import { LoginForm } from './login-form';

export const metadata: Metadata = { title: 'Sign in' };

const REASONS: Record<string, { tone: 'info' | 'warning'; text: string }> = {
  expired: { tone: 'warning', text: 'Your session expired. Sign in again to continue.' },
  mfa: { tone: 'warning', text: 'Console access needs a fresh authenticator-verified sign-in. Enter your password and a new code.' },
  signin: { tone: 'info', text: 'Sign in to continue.' },
  signed_out: { tone: 'info', text: 'You have signed out.' },
};

function safeNext(next: string | undefined): string {
  return next && next.startsWith('/') && !next.startsWith('//') && !next.startsWith('/api/') ? next : '/';
}

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ reason?: string; next?: string }> }) {
  const sp = await searchParams;
  const notice = sp.reason ? REASONS[sp.reason] : undefined;
  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <div className="hidden flex-col justify-between bg-navy-900 p-10 text-cream-50 lg:flex">
        <div className="flex items-center gap-2.5">
          <span aria-hidden className="relative grid size-9 place-items-center rounded-[10px] bg-cream-50 text-[14px] font-bold text-navy-900">
            CM
            <span className="absolute -end-0.5 -top-0.5 size-3 rounded-full border-2 border-navy-900 bg-coral-500" />
          </span>
          <span className="text-[15px] font-semibold">Creator Marketplace</span>
        </div>
        <div className="max-w-md">
          <p className="text-[28px] font-semibold leading-tight">Operations console</p>
          <p className="mt-3 text-[14px] leading-relaxed text-[#c9d3dd]">
            Review creators and businesses, keep deals moving, and handle payments and disputes. Every action you take here is permission-checked and recorded in the audit log.
          </p>
        </div>
        <p className="text-[12px] text-[#9fb0c1]">Staff accounts only. Authenticator code required.</p>
      </div>
      <div className="flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-[380px]">
          <h1 className="text-[22px] font-semibold text-navy-900">Sign in</h1>
          <p className="mt-1 text-[13px] text-muted">Use your staff email, password and the 6-digit code from your authenticator app.</p>
          {notice && (
            <div
              role="status"
              className={`mt-5 rounded-[12px] border px-3.5 py-2.5 text-[13px] ${notice.tone === 'warning' ? 'border-[#efdcb8] bg-warning-bg text-warning' : 'border-[#d5dee8] bg-info-bg text-navy-900'}`}
            >
              {notice.text}
            </div>
          )}
          <LoginForm next={safeNext(sp.next)} />
        </div>
      </div>
    </div>
  );
}
