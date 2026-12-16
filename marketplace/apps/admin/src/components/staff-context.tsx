'use client';
import { createContext, useCallback, useContext, type ReactNode } from 'react';
import { hasPermission, type AdminPermission } from '@cm/shared';
import type { PaymentMode, Staff } from '@/lib/types';

interface Ctx {
  staff: Staff;
  paymentMode: PaymentMode;
}

const StaffContext = createContext<Ctx | null>(null);

export function StaffProvider({ staff, paymentMode, children }: Ctx & { children: ReactNode }) {
  return <StaffContext.Provider value={{ staff, paymentMode }}>{children}</StaffContext.Provider>;
}

export function useStaff(): Ctx {
  const ctx = useContext(StaffContext);
  if (!ctx) throw new Error('useStaff must be used inside StaffProvider');
  return ctx;
}

/** UI hint only. The API re-checks every permission and answers 403 PERMISSION_DENIED. */
export function useCan(): (permission: AdminPermission) => boolean {
  const { staff } = useStaff();
  return useCallback((permission: AdminPermission) => hasPermission(staff.role, staff.permissions, permission), [staff]);
}
