'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { AdminPermission } from '@cm/shared';
import { useCan } from './staff-context';
import { cx } from './ui';

const ITEMS: { href: string; label: string; permission: AdminPermission }[] = [
  { href: '/settings/fees', label: 'Commission and fees', permission: 'settings.manage' },
  { href: '/settings/promotions', label: 'Free-tier promotions', permission: 'settings.manage' },
  { href: '/settings/review-workflow', label: 'Review workflow', permission: 'settings.manage' },
  { href: '/settings/content-and-cash-out', label: 'Content checks and cash out', permission: 'settings.manage' },
  { href: '/settings/feature-flags', label: 'Feature flags', permission: 'settings.manage' },
  { href: '/settings/categories', label: 'Categories', permission: 'settings.manage' },
  { href: '/settings/notification-templates', label: 'Notification templates', permission: 'settings.manage' },
  { href: '/settings/help-articles', label: 'Help articles', permission: 'support.manage' },
  { href: '/settings/compliance', label: 'Compliance and legal', permission: 'settings.manage' },
  { href: '/settings/staff', label: 'Staff and permissions', permission: 'settings.manage' },
];

export function SettingsNav() {
  const pathname = usePathname();
  const can = useCan();
  return (
    <nav aria-label="Settings sections" className="lg:sticky lg:top-4">
      <ul className="flex gap-1 overflow-x-auto lg:flex-col">
        {ITEMS.filter((i) => can(i.permission)).map((i) => {
          const active = pathname === i.href;
          return (
            <li key={i.href}>
              <Link
                href={i.href}
                aria-current={active ? 'page' : undefined}
                className={cx(
                  'block whitespace-nowrap rounded-[10px] border-s-2 px-3 py-1.5 text-[13px]',
                  active ? 'border-coral-500 bg-white font-semibold text-navy-900' : 'border-transparent text-muted hover:bg-white hover:text-navy-900',
                )}
              >
                {i.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
