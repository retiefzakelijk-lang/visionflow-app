import type { AdminPermission, UserRole } from '@cm/shared';

export interface ApiError {
  code: string;
  message: string;
  fields?: Record<string, string>;
  /** Set by the API on internal errors only. */
  requestId?: string;
}

export type ApiResult<T> = { ok: true; data: T } | { ok: false; status: number; error: ApiError };

export interface Staff {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  permissions: string[];
  mfa: boolean;
}

export type PaymentMode = 'sandbox' | 'live' | 'unavailable';

export type Permission = AdminPermission;
