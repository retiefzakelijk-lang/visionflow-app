import type { AdminPermission, UserRole } from './constants';

/**
 * Role -> default admin permissions. Admin users additionally have an explicit
 * permission list stored on their account; support agents NEVER get finance.* by default.
 */
export const DEFAULT_PERMISSIONS: Record<UserRole, readonly AdminPermission[]> = {
  business: [],
  creator: [],
  support: ['support.manage'],
  admin: [
    'users.review',
    'users.suspend',
    'permits.review',
    'content.review',
    'disputes.manage',
    'finance.view',
    'support.manage',
    'audit.view',
  ],
};

export function hasPermission(
  role: UserRole,
  granted: readonly string[] | null | undefined,
  needed: AdminPermission,
): boolean {
  if (role !== 'admin' && role !== 'support') return false;
  if (DEFAULT_PERMISSIONS[role].includes(needed)) return true;
  return (granted ?? []).includes(needed);
}

export const FINANCIAL_PERMISSIONS: readonly AdminPermission[] = ['finance.refund', 'finance.payout'];
