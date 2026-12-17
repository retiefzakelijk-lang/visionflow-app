# Creator Marketplace

A UAE-first marketplace where businesses find, book and pay content creators, and creators
deliver, get approved and get paid. All prices are in AED. The product is English-first and
ready for Arabic/RTL.

- **Mobile app** (`apps/mobile`, Expo): business and creator journeys.
- **Admin console** (`apps/admin`, Next.js): reviews, deals, payments, disputes, settings, audit.
- **API** (`apps/api`, Fastify + PostgreSQL): the single authority for money, status and
  permissions.
- **Shared domain core** (`packages/shared`): fees, deal state machine, schemas, DTOs.

> **Sandbox only.** Payments run through a sandbox provider that behaves like a real one:
> hosted checkout, signed webhooks and idempotency. **No real money moves**, and the apps say so.
> Going live needs an approved payment partner. See
> [docs/PAYMENTS_AND_COMPLIANCE.md](docs/PAYMENTS_AND_COMPLIANCE.md).

## Quick start

Requirements: Node 20+ (22 recommended), pnpm 10, PostgreSQL 16.

```bash
cd marketplace
pnpm install
cp .env.example .env          # then replace every change-me value (openssl rand -hex 32)

# Postgres: role cm/cm with two databases
createuser -s cm && psql -c "ALTER USER cm PASSWORD 'cm'"
createdb -O cm creator_marketplace && createdb -O cm creator_marketplace_test

pnpm --filter @cm/api db:reset   # migrate + demo seed; prints demo logins and a local admin TOTP secret
pnpm dev:api                     # http://localhost:4000  (GET /v1/health)
pnpm dev:admin                   # http://localhost:3000
pnpm dev:mobile                  # Expo: press i / a / w
```

Demo logins are printed by the seed. All seeded records are flagged as sample data:

- Business: `palmandbean@demo.creator-marketplace.local`.
- Creators: `layla@`, `omar@`, `nadia@` and `sara@demo.creator-marketplace.local`.
- Password: `SEED_DEMO_PASSWORD`, default `demo-password-2026`.

A clickable, browser-only build of the mobile app with this sample data (the real API on an
in-browser Postgres) can be built with `tools/browser-demo`. See its README.
- The admin password and TOTP secret are generated per seed and shown only in your terminal.

## Checks

```bash
pnpm lint && pnpm typecheck && pnpm test
```

API tests are integration tests against a real Postgres test database (`TEST_DATABASE_URL`). They
cover the complete demo flow plus every scenario in spec §27. See
[docs/QA_CHECKLIST.md](docs/QA_CHECKLIST.md).

## Documentation

| Doc | What it covers |
| --- | --- |
| [docs/PRODUCT_SPEC.md](docs/PRODUCT_SPEC.md) | The full product and engineering brief |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Components, principles, auth, uploads, testing |
| [docs/DATABASE.md](docs/DATABASE.md) | Schema, conventions, integrity guarantees |
| [docs/PAYMENTS_AND_COMPLIANCE.md](docs/PAYMENTS_AND_COMPLIANCE.md) | Money flow, fees and rounding, ledger, payouts, compliance boundaries, go-live list |
| [docs/ASSISTANT.md](docs/ASSISTANT.md) | Help assistant chat: what it answers from, its two modes and its limits |
| [docs/MATCHING.md](docs/MATCHING.md) | Match assistant, recommendations, results dashboard: how ranking works and what the AI may do |
| [docs/SECURITY.md](docs/SECURITY.md) | Protections in the code, the security review and its fixes, and what must be set up before launch |
| [docs/SECRETS_AND_ACCESS.md](docs/SECRETS_AND_ACCESS.md) | Every login, key and secret: where it comes from and where it goes |
| [docs/QA_CHECKLIST.md](docs/QA_CHECKLIST.md) | Automated coverage map and manual release checks |
| [CLAUDE.md](CLAUDE.md) | Rules and conventions for contributors and coding agents |

## Status

| Area | State |
| --- | --- |
| Domain core, API, database | Implemented; 34 unit + 44 integration tests (real Postgres) |
| Admin console | Implemented; typecheck, lint, production build and a browser walk-through pass. See `apps/admin/README.md` |
| Mobile app | Implemented on Expo SDK 54; typecheck, lint, 26 unit tests and web export pass. Driven end to end on web; not yet run on a device or simulator. See `apps/mobile/README.md` |
| Payments | Sandbox provider only (`PAYMENT_PROVIDER=mock`); live adapter not written |
| Payouts | Sandbox onboarding and settlement; real KYC/payouts need the provider |
| Email/SMS/push | `log` drivers (stored in `outbound_messages`); production providers needed |
| File storage | Local disk with signed URLs; object storage and malware scanning needed (`scan_status = unavailable`) |
| Social metrics | Creator-submitted, with optional staff review; no platform API integrations |
| Arabic UI | Layout is RTL-ready; translations not written (`arabic_ui` flag off) |
| Not built yet | Push notifications, notification preferences, account deletion, creator permit form (mobile); campaign/analytics admin screens, metric verification UI |
| Upgrades | Pinned to Expo SDK 54 and Next.js 15; newer majors (Expo 58, Next 16) exist and need a planned upgrade |
