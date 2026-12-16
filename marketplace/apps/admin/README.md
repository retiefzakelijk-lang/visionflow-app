# @cm/admin — operations console

Next.js 15 (App Router) + React 19 + Tailwind v4 web console for Creator Marketplace staff.

## Run

```bash
# from the monorepo root; the API must be running (pnpm dev:api) on :4000
pnpm --filter @cm/admin dev        # http://localhost:3000
pnpm --filter @cm/admin typecheck
pnpm --filter @cm/admin lint
pnpm --filter @cm/admin build && pnpm --filter @cm/admin start
```

Sign in with a staff (admin or support) account: email, password and the 6-digit code from the
authenticator app enrolled for that account. Non-staff accounts are refused.

## Environment

| Variable | Where | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_API_URL` | public | API base URL (default `http://localhost:4000`). No secrets. |
| `API_URL` | server only, optional | Overrides the API URL used by route handlers / server components. |
| `ADMIN_COOKIE_SECURE` | server only, optional | Session cookies are `Secure` by default (browsers treat `http://localhost` as secure). Set `false` only to serve over plain HTTP on another host. |

See `.env.example`.

## Auth model

- The browser never holds an API token. `POST /api/auth/login` (route handler) calls
  `POST /v1/auth/login` with the TOTP code and stores the access and refresh tokens in
  `httpOnly`, `Secure`, `SameSite=Strict` cookies.
- Server components read the access cookie and call the API with a Bearer header
  (`src/lib/server-api.ts`). Client components call the same-origin proxy
  `/api/proxy/v1/admin/...` (`src/app/api/proxy/[...path]/route.ts`), which attaches the token,
  only forwards `/v1/admin/*` and `/v1/me`, and rejects cross-origin state-changing requests.
- `src/middleware.ts` guards every console route and refreshes an expiring access token via
  `POST /v1/auth/refresh` (rotation is de-duplicated per refresh token). A refresh carries
  forward the time of the original TOTP sign-in, so staff stay signed in for
  `ADMIN_MFA_SESSION_HOURS` (default 8). After that the API answers `403 MFA_REQUIRED` and the
  console sends the user back to sign-in. A refresh can never create or extend an MFA session.
- Sign-out (`POST /api/auth/logout`) revokes the refresh token at the API and clears cookies.
- Permissions: navigation and actions are hidden or disabled with `hasPermission` from
  `@cm/shared`; the API remains the real gate and `403 PERMISSION_DENIED` is shown in place.
- `/api/media` re-serves signed API storage images (the API sends
  `Cross-Origin-Resource-Policy: same-origin`); it only accepts `/v1/storage/get/` URLs on the
  API origin and only for a signed-in session.

## Conventions

- Amounts are integer fils and are formatted with `formatAED`; times are shown in UAE time.
- Records with `isDemo: true` carry a "Sample data" badge. Creator-provided metrics are labelled
  "Creator provided · unverified"; only `admin_verified` is shown as verified.
- Destructive and financial actions open a confirmation dialog that shows the amount and
  consequence and requires a typed reason (sent with `confirm: true` where the API requires it).
- Sandbox-only payout settlement controls appear only when the API reports `paymentMode: sandbox`.
