'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState, type ComponentType, type ReactNode } from 'react';
import {
  Banknote, Building2, ClipboardCheck, CreditCard, FileBadge, Handshake, LayoutDashboard, LifeBuoy, LogOut, Menu,
  Scale, ScrollText, Settings, ShieldCheck, UserRound, Users, Webhook, X, FlaskConical,
} from 'lucide-react';
import { DEFAULT_PERMISSIONS, type AdminPermission } from '@cm/shared';
import { useCan, useStaff } from './staff-context';
import { cx } from './ui';

interface NavItem {
  href: string;
  label: string;
  icon: ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
  permission: AdminPermission;
  /** Path prefix that marks the item active (defaults to href). */
  match?: string;
}

const NAV: { heading?: string; items: NavItem[] }[] = [
  { items: [{ href: '/', label: 'Overview', icon: LayoutDashboard, permission: 'users.review' }] },
  {
    heading: 'Users',
    items: [
      { href: '/users', label: 'All users', icon: Users, permission: 'users.review' },
      { href: '/businesses', label: 'Businesses', icon: Building2, permission: 'users.review' },
      { href: '/creators', label: 'Creators', icon: UserRound, permission: 'users.review' },
      { href: '/verification', label: 'Legal verification', icon: FileBadge, permission: 'users.review' },
      { href: '/permits', label: 'Permit review', icon: FileBadge, permission: 'permits.review' },
    ],
  },
  {
    heading: 'Marketplace',
    items: [
      { href: '/deals', label: 'Deals', icon: Handshake, permission: 'users.review' },
      { href: '/content', label: 'Content review', icon: ClipboardCheck, permission: 'content.review' },
    ],
  },
  {
    heading: 'Money',
    items: [
      { href: '/payments', label: 'Payments', icon: CreditCard, permission: 'finance.view' },
      { href: '/payouts', label: 'Payouts', icon: Banknote, permission: 'finance.view' },
      { href: '/provider-events', label: 'Provider events', icon: Webhook, permission: 'finance.view' },
    ],
  },
  {
    heading: 'Resolution',
    items: [
      { href: '/disputes', label: 'Disputes', icon: Scale, permission: 'disputes.manage' },
      { href: '/support', label: 'Support', icon: LifeBuoy, permission: 'support.manage' },
    ],
  },
  {
    heading: 'Platform',
    items: [
      { href: '/settings/fees', match: '/settings', label: 'Settings', icon: Settings, permission: 'settings.manage' },
      { href: '/audit-log', label: 'Audit log', icon: ScrollText, permission: 'audit.view' },
    ],
  },
];

function isActive(pathname: string, href: string) {
  return href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(`${href}/`);
}

function Nav({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const can = useCan();
  return (
    <nav aria-label="Console" className="flex-1 overflow-y-auto px-3 py-3">
      {NAV.map((group, gi) => {
        const items = group.items.filter((i) => can(i.permission));
        if (!items.length) return null;
        return (
          <div key={gi} className="mb-3">
            {group.heading && <p className="px-2 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wider text-muted">{group.heading}</p>}
            <ul className="space-y-0.5">
              {items.map((item) => {
                const active = isActive(pathname, item.match ?? item.href);
                const Icon = item.icon;
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={onNavigate}
                      aria-current={active ? 'page' : undefined}
                      className={cx(
                        'relative flex items-center gap-2.5 rounded-[10px] px-2.5 py-1.5 text-[13px] font-medium',
                        active ? 'bg-navy-900 text-white' : 'text-[#33414e] hover:bg-navy-50 hover:text-navy-900',
                      )}
                    >
                      <Icon aria-hidden className="size-4 shrink-0" />
                      {item.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </nav>
  );
}

function StaffCard() {
  const { staff } = useStaff();
  const effective = Array.from(new Set([...(DEFAULT_PERMISSIONS[staff.role] ?? []), ...staff.permissions])).sort();
  return (
    <div className="border-t border-line p-3">
      <div className="flex items-start gap-2.5 px-1">
        <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full bg-navy-50 text-[11px] font-semibold text-navy-900">
          {staff.fullName.split(/\s+/).map((p) => p[0]).join('').slice(0, 2).toUpperCase()}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-semibold text-navy-900">{staff.fullName}</p>
          <p className="truncate text-[12px] text-muted" title={staff.email}>{staff.email}</p>
          <p className="mt-0.5 flex items-center gap-1 text-[11.5px] text-muted">
            <ShieldCheck aria-hidden className="size-3.5 text-success" />
            {staff.role === 'admin' ? 'Administrator' : 'Support agent'}
            {staff.mfa ? ' · MFA session' : ''}
          </p>
        </div>
      </div>
      <details className="group mt-2 px-1">
        <summary className="cursor-pointer select-none rounded-md text-[12px] font-medium text-navy-900 hover:underline">
          Permissions ({effective.length})
        </summary>
        <ul className="mt-1.5 flex flex-wrap gap-1">
          {effective.map((p) => (
            <li key={p} className="rounded-md border border-line bg-cream-50 px-1.5 py-0.5 font-mono text-[10.5px] text-[#33414e]">
              {p}
            </li>
          ))}
        </ul>
      </details>
      <form action="/api/auth/logout" method="post" className="mt-3">
        <button type="submit" className="btn btn-secondary btn-sm w-full">
          <LogOut aria-hidden className="size-3.5" /> Sign out
        </button>
      </form>
    </div>
  );
}

function Brand() {
  return (
    <div className="flex items-center gap-2.5 px-4 py-4">
      <span aria-hidden className="relative grid size-8 place-items-center rounded-[9px] bg-navy-900 text-[13px] font-bold text-cream-50">
        CM
        <span className="absolute -end-0.5 -top-0.5 size-2.5 rounded-full border-2 border-white bg-coral-500" />
      </span>
      <div className="leading-tight">
        <p className="text-[13px] font-semibold text-navy-900">Creator Marketplace</p>
        <p className="text-[11.5px] text-muted">Operations console</p>
      </div>
    </div>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const { paymentMode } = useStaff();
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <div className="min-h-dvh lg:flex">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:start-3 focus:top-3 focus:z-50 focus:rounded-md focus:bg-white focus:px-3 focus:py-2">
        Skip to content
      </a>
      <aside className="sticky top-0 hidden h-dvh w-[248px] shrink-0 flex-col border-e border-line bg-white lg:flex">
        <Brand />
        <Nav />
        <StaffCard />
      </aside>

      <div className="flex items-center justify-between border-b border-line bg-white px-4 py-2 lg:hidden">
        <Brand />
        <button type="button" className="btn btn-ghost" aria-expanded={open} aria-controls="mobile-nav" onClick={() => setOpen((v) => !v)}>
          {open ? <X aria-hidden className="size-5" /> : <Menu aria-hidden className="size-5" />}
          <span className="sr-only">{open ? 'Close navigation' : 'Open navigation'}</span>
        </button>
      </div>
      {open && (
        <div id="mobile-nav" className="fixed inset-0 z-40 flex lg:hidden">
          <div className="absolute inset-0 bg-navy-900/40" onClick={() => setOpen(false)} aria-hidden />
          <div className="relative flex h-full w-[280px] flex-col bg-white shadow-xl">
            <Brand />
            <Nav onNavigate={() => setOpen(false)} />
            <StaffCard />
          </div>
        </div>
      )}

      <div className="min-w-0 flex-1">
        {paymentMode === 'sandbox' && (
          <div role="status" className="flex items-center justify-center gap-2 border-b border-[#efdcb8] bg-warning-bg px-4 py-1.5 text-[12.5px] font-semibold text-warning">
            <FlaskConical aria-hidden className="size-4" />
            Sandbox payments — no real money moves
          </div>
        )}
        {paymentMode === 'unavailable' && (
          <div role="status" className="border-b border-[#efcfcf] bg-danger-bg px-4 py-1.5 text-center text-[12.5px] font-semibold text-danger">
            Payments are not configured — checkout, refunds and payouts are unavailable
          </div>
        )}
        <main id="main" className="mx-auto w-full max-w-[1400px] px-5 py-6 lg:px-8">
          {children}
        </main>
      </div>
    </div>
  );
}
