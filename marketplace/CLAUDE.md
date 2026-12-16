# CLAUDE.md — working on Creator Marketplace

UAE-first influencer-to-business marketplace. The pnpm monorepo lives in `marketplace/`. The
repository root holds an unrelated older app (VisionFlow), so do not touch it when working here.

The full product spec is `docs/PRODUCT_SPEC.md`, the canonical brief. Read the relevant section
before changing behaviour.

## Commands (run from `marketplace/`)

```
pnpm install
service postgresql start            # local Postgres 16; role cm/cm, dbs creator_marketplace(_test)
pnpm db:migrate
pnpm --filter @cm/api db:reset      # drop + migrate + demo seed (local only)
pnpm dev:api                        # API on :4000
pnpm dev:admin                      # admin console on :3000
pnpm dev:mobile                     # Expo
pnpm lint && pnpm typecheck && pnpm test
```

## Non-negotiable rules

- **Money:** integer fils only. Every fee, total and payout is computed by `calculateQuote`
  (`packages/shared/src/fees.ts`) **on the server**. Never accept an amount from a client
  except as `expectedTotal` to compare against.
- **Payments:** never mark a payment successful from a client return or redirect. Only a verified
  webhook or a provider status check can do that. Keep webhook handling idempotent
  (`provider_events`). `MockPaymentProvider` must stay impossible in production
  (`config.ts` enforces this).
- **Status:** change `deals.status` only through `transitionDeal()`, and add any new transition to
  `DEAL_TRANSITIONS` in the shared state machine, with tests.
- **Transactions:** if a write must persist when the request fails (attempt counters, revocations,
  provider declines), commit it first and throw after the transaction. A throw inside `db.tx`
  rolls everything back.
- **Security:**
  - Secrets live only in the server environment. Clients get only `EXPO_PUBLIC_*` /
    `NEXT_PUBLIC_*` values.
  - Staff routes use `requireStaff(permission)`, which requires MFA. Financial permissions are
    explicit.
  - Audit every staff action with `audit()`.
- **Honesty:**
  - Sample data is flagged `is_demo` and labelled in the UI.
  - Creator metrics show their source, and nothing is "verified" without verification.
  - Sandbox is labelled as sandbox.
  - Do not describe the platform as holding funds.
  - Do not invent legal answers. Make them configurable settings instead.
- **No AI decisions on money or disputes.**
- **UI:** no emoji icons, no filler copy, no competitor branding. Use the design tokens from
  spec §5. Use logical start/end layout so the app is ready for RTL.

## Where things are

| Concern | Location |
| --- | --- |
| Domain rules (fees, state machine, offers, checklist, permissions, schemas, DTOs) | `packages/shared/src` |
| HTTP routes | `apps/api/src/routes` |
| Business logic | `apps/api/src/services` (deals, offers, payments, delivery, profiles, promotions, notifications, uploads) |
| Provider adapters | `apps/api/src/providers` |
| Schema | `db/migrations` (forward-only; add a new file and never edit an applied one) |
| Integration tests | `apps/api/test`; helpers in `test/helpers.ts` |

## Adding a feature

1. Update shared schemas, DTOs and the state machine if needed, with unit tests.
2. Add a migration if the schema changes, and document it in `docs/DATABASE.md`.
3. Implement the service and route with server-side validation and authorisation.
4. Add an integration test in `apps/api/test`, including at least one negative case.
5. Build the UI with loading, empty and error states.
6. Run `pnpm lint && pnpm typecheck && pnpm test`.
