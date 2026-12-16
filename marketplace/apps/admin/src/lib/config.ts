/**
 * Runtime configuration. Only NEXT_PUBLIC_API_URL is public; API_URL (optional) is a
 * server-only override for reaching the API from route handlers and server components.
 */
export const API_URL = (process.env.API_URL ?? process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000').replace(/\/+$/, '');

export const ACCESS_COOKIE = 'cm_admin_access';
export const REFRESH_COOKIE = 'cm_admin_refresh';

/** Upper bound on how long the console keeps a refresh token, regardless of the API's TTL. */
export const REFRESH_COOKIE_MAX_AGE_SECONDS = 12 * 60 * 60;

export interface CookieOptions {
  httpOnly: true;
  secure: boolean;
  sameSite: 'strict';
  path: '/';
  maxAge: number;
}

export function sessionCookieOptions(maxAgeSeconds: number): CookieOptions {
  return {
    httpOnly: true,
    // Browsers treat http://localhost as a secure context, so Secure cookies work in local dev.
    secure: process.env.ADMIN_COOKIE_SECURE !== 'false',
    sameSite: 'strict',
    path: '/',
    maxAge: Math.max(0, Math.floor(maxAgeSeconds)),
  };
}
