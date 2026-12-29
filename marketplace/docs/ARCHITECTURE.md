# Architecture

## Overview

```
marketplace/
├── packages/shared   Domain core shared by every app: money, fees, deal state machine,
│                     offer rules, review checklist, permissions, zod schemas, API DTOs.
├── apps/api          Fastify 5 + Postgres. The only place where money, status and
│                     permissions are decided. Provider adapters live here.
├── apps/admin        Next.js 15 operations console for staff (MFA required).
├── apps/mobile       Expo (React Native) app for businesses and creators.
└── db/migrations     Forward-only SQL migrations (schema, reference data).
```

```
 Mobile app (Expo) ──┐                         ┌── Payment provider (sandbox page today)
                     ├── HTTPS /v1 ── API ─────┤      ↳ signed webhooks → /v1/webhooks/payments/:provider
 Admin console ──────┘   (JWT)        │        ├── Storage (local disk, signed URLs)
  (server-side proxy,                 │        ├── Email/SMS (log driver → outbound_messages)
   httpOnly cookies)                  │        └── Push (log driver)
                                      ▼
                                  PostgreSQL
              (constraints and triggers protect money, terms and history)
```

## Principles

1. **The server decides.** Clients render server state and send intents. Prices, fees, payouts,
   statuses and permissions are computed and validated in the API only. Clients import
   `@cm/shared` for labels, formatting and form validation. They never use it for authoritative
   amounts.
2. **One state machine.** `packages/shared/src/deal-state-machine.ts` defines every deal status
   and transition, including the actor roles allowed to perform each one. In the API,
   `transitionDeal()` (`apps/api/src/services/deals.ts`) is the only code that writes
   `deals.status`. It writes an activity event and a system message in the same transaction.
3. **The database is the last line of defence.** Agreed terms, offer versions, submissions and
   payment amounts are immutable. The ledger and audit log are append-only. Financial rows cannot
   be deleted. Partial unique indexes enforce one active offer version, one successful payment,
   one active payout and one open dispute per deal.
4. **Providers behind interfaces.** Payments (`providers/payments/types.ts`), storage, email and
   push are adapters. The sandbox implementations behave like real providers, including hosted
   checkout, HMAC-signed webhooks and idempotency keys, so swapping in a live adapter changes no
   business logic.
5. **Honest modes.** `/v1/health` and `/v1/config` report `paymentMode`
   (`sandbox` / `live` / `unavailable`). Both clients show a sandbox banner, and nothing claims to
   be live without a live adapter.

## API

- Fastify 5, zod validation (`parse(schema, body)`), consistent error shape
  `{ error: { code, message, fields? } }`.
- `buildApp({ cfg })` in `src/server.ts` builds the context (db, tokens, storage, payments, email,
  push, signer) and registers routes under `/v1`. The sandbox provider pages are served at
  `/sandbox/*`.
- Guards: `requireUser` (active account), `requireRole`, and `requireStaff(permission)`.
  `requireStaff` needs an admin or support role, an MFA session (`mfa` claim) and the specific
  permission.
- Transactions: `db.tx(fn)`. Rows are locked with `SELECT … FOR UPDATE` (`lockDeal`) before a
  transition. **Rule:** a write that must survive an error, such as a failed-attempt counter, a
  token-family revocation or a provider decline, is committed first, and the error is thrown after
  the transaction.
- Background jobs (`src/jobs.ts`, `RUN_JOBS=true`) expire stale offers and escalate overdue reviews
  to staff. They never auto-approve content or release money.
- Rate limits: global (`RATE_LIMIT_MAX`) and stricter on auth endpoints (`AUTH_RATE_LIMIT_MAX`). Counters are per signed-in user (verified token) and per IP for signed-out requests, so users sharing one mobile-network IP do not block each other, and sign-up, sign-in and reset stay per IP.
  Provider webhook routes (payments, ID check, email events) have a per-IP limit (`WEBHOOK_RATE_LIMIT_MAX`, default 600 a minute) and a body cap (`WEBHOOK_BODY_LIMIT_BYTES`, default 256 KiB, answered with 413); they were unlimited before run 10. Email and ID check webhooks also accept an optional `*_WEBHOOK_SECRET_PREVIOUS` during rotation (run 11).
  Sensitive business flows have their own per-minute limit (times `ROUTE_RATE_LIMIT_SCALE`): create offer 30, create campaign 20, apply to campaign 30, browse creators 120, counter offer 30, accept offer 30, accept application 30, open dispute 10, support ticket reply 30, plus the earlier ones for checkout, uploads, messages, reports and support.

### Authentication

| Item | Behaviour |
| --- | --- |
| Passwords | scrypt with per-user salt. Locked for 15 minutes after 8 failed attempts. Unknown and wrong credentials give identical errors. |
| Access token | JWT (HS256, 15 minutes) with `sub`, `role` and `mfa` claims. |
| Refresh token | Opaque, stored hashed, rotated on every use. Reusing a rotated token revokes the whole family. A refresh only carries forward the time of the original TOTP sign-in, so a staff session keeps admin access for `ADMIN_MFA_SESSION_HOURS` (default 8) and a refresh **never** creates or extends an MFA session. |
| Session lifetime | Decision (ASVS 7.1.1, 7.3.1, 7.3.2): idle timeout `REFRESH_TOKEN_TTL_DAYS` (default 30, each rotation renews it); absolute lifetime `SESSION_MAX_DAYS` (default 90) since sign-in, after which a refresh is refused, the session family is revoked and the person signs in again. Access tokens last 15 minutes. Staff MFA access lasts `ADMIN_MFA_SESSION_HOURS`. Owner may change the numbers; they are not legal advice. |
| Email verification and reset | 6-digit codes, hashed, 10-minute expiry, 5 attempts, 60-second resend cooldown. |
| Staff | TOTP is required at sign-in (`ADMIN_MFA_REQUIRED`, which cannot be disabled in production). The support role never receives `finance.*`. Admins need explicit `finance.refund` and `finance.payout`. |
| Audit | Every staff action writes `audit_logs` (append-only, hash-chained; staff can check the chain). |
| Sessions | Owners list and end their sessions (`/v1/me/sessions`, password re-checked before ending any; staff can end all of one customer's); a sign-in from a new device, a password reset and an ended session send the owner an email alert. |

### Uploads

`POST /v1/uploads` validates the purpose, MIME type and size, and returns a short-lived signed PUT
URL. The upload handler streams to storage with a byte cap and checks magic bytes against the
declared type (`FILE_TYPE_MISMATCH`). Private purposes (permits, verification documents,
evidence) are readable only by the owner and authorised staff through signed GET URLs.

## Admin console

Next.js App Router. Tokens are held in httpOnly cookies, and API calls are proxied server-side, so
no token reaches browser JavaScript. Actions are hidden or disabled based on `hasPermission`, but
the API remains the real gate.

## Mobile app

Expo Router with role-based tab groups for business and creator, TanStack Query for server state
and react-hook-form with the shared zod schemas. Tokens are stored in `expo-secure-store`.
Hosted checkout opens in the system browser. On return, the app calls
`POST /v1/payments/:id/return` and polls the deal until the server reports `payment_funded`.

## Testing

| Layer | What it covers | Command |
| --- | --- | --- |
| `packages/shared` | Fee maths, rounding, state machine, offer rules | `pnpm --filter @cm/shared test` |
| `apps/api` | Integration against a real Postgres test database: full demo flow, payments, offers, content, permissions, disputes, promotions, auth | `pnpm --filter @cm/api test` |
| Clients | Typecheck, lint, unit tests for helpers, production build | see each app's README |

## Extending

- **Live payment provider:** implement `PaymentProvider`, add it to the `PAYMENT_PROVIDER` enum
  and to `buildContext`, and mirror `test/payments.test.ts` against its test mode. See
  `PAYMENTS_AND_COMPLIANCE.md` §9.
- **Object storage:** implement the `StorageProvider` interface (signed URLs plus streaming
  writes) and set `scan_status` from a malware scanner.
- **Arabic:** the `arabic_ui` flag exists. Clients use logical start/end layout. Add translations
  and enable RTL via `I18nManager`.
