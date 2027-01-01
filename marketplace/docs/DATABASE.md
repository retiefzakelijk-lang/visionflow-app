# Database

PostgreSQL 16. Migrations are plain SQL in `db/migrations`, applied in filename order by
`apps/api/src/scripts/migrate.ts`. They are forward-only and tracked in `schema_migrations`.
`--reset` drops the schema and is refused when `NODE_ENV=production`.

```
pnpm db:migrate              # apply pending migrations
pnpm --filter @cm/api db:reset   # local only: drop, migrate, seed demo data
```

| File | Contents |
| --- | --- |
| `0001_init.sql` | Full schema, constraints, triggers, indexes |
| `0002_reference_data.sql` | Categories, cities, platform settings (fees, review workflow, brand, legal, compliance), feature flags, notification templates, help articles |
| `0003_sandbox_provider.sql` | `sandbox_provider_objects`: state for the sandbox payment provider |

## Conventions

- Primary keys are `uuid` (`gen_random_uuid()`). Times are `timestamptz`.
- **Money is `bigint` minor units (fils)** with currency `AED`. There are no floats anywhere.
  Postgres `int8` is parsed into JS `number` (safe up to 2^53, far beyond any deal size).
- Status columns use `CHECK` constraints that mirror `packages/shared/src/constants.ts` and the
  deal state machine.
- `updated_at` is maintained by `set_updated_at()` triggers.
- `is_demo` on users, business and creator profiles, campaigns and deals marks seeded sample data.
  Clients label it.

## Tables by domain

**Identity:** `users`, `refresh_tokens` (hashed, family id), `verification_codes` (hashed),
`outbound_messages` (log email/SMS driver).

**Reference:** `categories`, `cities`, `platform_settings` (jsonb by key), `feature_flags`,
`notification_templates`, `help_articles`.

**Profiles:**
- `business_profiles`, `business_members`.
- `creator_profiles`. The denormalised `search_*` columns are recomputed server-side.
- `creator_category_links`, `social_accounts`, `social_metrics_snapshots` (with a source:
  `creator_submitted`, `admin_verified` or `platform_api`).
- `creator_portfolio_items`, `creator_packages`, `package_addons`.
- `permit_submissions`, `verification_documents`, `saved_creators`, `uploads`.

**Campaigns:** `campaigns`, `campaign_deliverables`, `campaign_applications` (behind the
`campaign_briefs` flag).

**Deals:**
- `deals`: reference `CM-1001…` and status; the `agreed_*` terms are frozen at acceptance;
  `draft_terms`.
- `offers`, `offer_versions` (immutable terms; one `active` version per deal).
- `deal_deliverables`, `deal_requirements`, `deal_activity_events` (history).
- `deal_content_submissions` (immutable versions), `deal_content_files`, `deal_reviews`.
- `deal_post_links`, `deal_metrics_snapshots`, `deal_ratings`.
- Migration `0005_content_checks_and_cash_out`:
  - `deal_content_submissions.status` gains `auto_declined`.
  - `deal_content_submissions` gains `automated_check` (jsonb report), `ai_advisory` (jsonb)
    and `ai_advisory_status`.
  - `deals.payout_available_at` stores when creator cash out opens.
  - `deal_post_links.link_check` stores the link check result.
  - New settings `content_checks` and `payout_release`.
  - New notification templates `content_declined` and `cash_out_available`.

**Legal verification (migration `0007_legal_verification_and_uae_pass`):**
- `business_profiles` gains `legal_name`, `licence_authority`, `licence_expires_on`,
  `signatory_name`, `signatory_role`, `trn`, `legal_submitted_at`.
- `creator_profiles` gains `date_of_birth`, `residency`, `id_type`, `licence_*`, `trn`,
  `identity_status` (set to `verified` only by staff) and its review fields.
- `verification_documents.kind` gains `signatory_id`, `vat_certificate`, `freelance_licence`.
- `users` gains `uaepass_uuid` (unique), `uaepass_user_type`, `uaepass_full_name`,
  `uaepass_linked_at`. The Emirates ID number is never stored.
- `oauth_states`: one-time state and ticket hashes for the UAE PASS redirect.
- `compliance` setting gains `requireBusinessVerificationToPay`,
  `requireCreatorIdentityForPayout` and `minimumCreatorAge`.

Migration `0006_fee_included_in_price` switches the fee mode to `creator_pays_fee`.

**Messaging and safety:** `conversations`, `messages`, `conversation_reads`, `reports`,
`user_blocks`.

**Money:**
- `payment_customers`, `connected_accounts`.
- `fee_calculations` (a snapshot of the quote and settings for each checkout).
- `payments` (unique idempotency key; one success per deal), `payment_attempts`.
- `provider_events` (unique `(provider, event_id)`), `refunds`, `payouts` (one active per deal).
- `ledger_entries` (append-only).
- `promotion_campaigns`, `promotion_enrolments`, `promotion_redemptions`.

**Disputes and support:** `disputes` (one open per deal), `dispute_evidence`, `support_tickets`
(`T-…`), `support_messages`, `admin_notes`.

**Audit and telemetry:**
- `audit_logs` (append-only).
- `notifications`, `notification_preferences`, `push_tokens`.
- `product_events`: analytics, with the user id stored only as a keyed hash.

**Matching (migration `0008_matching_and_audience`):**

- `creator_profiles.audience_groups` (`locals`, `expats`, `tourists`): who the creator says mostly
  follows them. Creator-submitted and shown as such.
- `business_profiles.target_market` (`locals`, `expats`, `tourists`, `everyone`): who the business
  usually wants to reach.
- `match_requests`: each brief given to the match assistant, how it was read (`parsed`, `method` =
  `rules` or `ai_assisted`) and the creators recommended with their scores.
- `creator_interests`: a creator telling a recommended business they are interested (one row per
  pair; the business is notified once).
- `platform_settings.matching` = `{"aiBriefReading": false}` and the `creator_interested`
  notification template.

**Help assistant (migration `0009_help_assistant`):**

- `assistant_messages`: each person's chat with the help assistant (question or reply, how the
  reply was produced, the articles it cites, and whether it suggested a person).
- `platform_settings.assistant` = `{"aiAnswers": false}`.
- Thirteen more help articles, and the fee and payout articles brought in line with the fee being
  included in the price and the cash-out hold.

### Migration 0010: security hardening

- `oauth_states.verifier_hash`: hash of the secret returned to the caller of
  `/auth/uaepass/start`; completing the flow requires the secret.
- `oauth_states.result_uuid`, `result_user_type`, `result_full_name`: what UAE PASS returned,
  held until the starting device completes the flow. Nothing is written to `users` before then.
- `users.mfa_last_step`: last accepted authenticator time step, so a code works once.

### Migration 0011: session version

- `users.token_version`: carried in every access token; raised on sign-out and password reset
  so older access tokens stop working at once.
- `users.mfa_secret` now holds an encrypted value (`enc:v1:…`); older plain values are
  encrypted on the next staff sign-in.

### Migration 0012: phone codes and terms acceptance

- `outbound_messages.channel` now allows `email`, `sms`, `whatsapp`, `push`.
- `users.phone_verified_number`: the number that was verified. A number can be verified on one account only.
- `terms_acceptances`: one row per accepted document (`terms`, `privacy`, `creator_rules`, `business_rules`, `payment_terms`) with version, context (`signup`, `payment`, `update`), deal id, IP and time.
- `platform_settings`: new compliance flags (`requirePhoneVerification`, `requireLicenceBeforeOffers`, `requireCreatorPhoto`), legal company details (`companyName`, `companyAddress`, `governingLaw`, `disputeCourts`, `reviewedByLawyer`) and `brand.social` links.

### Migrations 0013 to 0019

- 0013: sets `compliance.requirePhoneVerification` to false (email only at launch).
- 0014 `identity_sessions`: one row per hosted ID check session (Didit), keyed by the provider session id, with the outcome. No images are kept here.
- 0015: `uploads.status` allows `deleted` and `uploads.deleted_at` is added. ID document files are deleted after `compliance.idDocumentRetentionDays`; the decision stays on the profile.
- 0016: `marketing_sends` and `match_pushes` record what was sent so weekly limits and repeats are enforced; adds the `perfect_match` notification template. Limits live in the `engagement` setting.
- 0017: product name is now Zinfluence. Only replaces the old default brand name, a name an admin set is kept.
- 0018: `refresh_tokens.ip`; `audit_logs` gets `seq`, `prev_hash` and `row_hash` (a hash chain written by a trigger under an advisory lock). Rows from before the migration have no hash and sit outside the chain. Check it with `GET /v1/admin/audit-chain` (needs `audit.view`).
- 0019: `outbound_messages.delivery_status` and `delivery_updated_at`; `email_suppressions` (bounced, complained, unsubscribed addresses). A bounced address gets no mail, a complained or unsubscribed one gets no product news.
- No migration: `compliance.outboundMessageRetentionDays` (setting, default 0 = keep) makes the background job delete `outbound_messages` rows older than that many days, with one `outbound_messages.purged` audit entry holding only the count.

## Integrity guarantees enforced in the database

| Guarantee | Mechanism |
| --- | --- |
| Agreed terms never change after acceptance | `deals_protect_terms` trigger |
| Offer versions are immutable and never deleted | `offer_versions_immutable`, `offer_versions_no_delete` |
| Only one active offer version per deal | `offer_versions_one_active` partial unique index |
| Content submissions are immutable versions | `submissions_immutable`, `submissions_no_delete` |
| Deal history is never deleted | `deal_activity_no_delete` |
| Payment amount is immutable; payments, refunds, payouts, attempts, provider events and fee calculations are never deleted | `payments_amount_immutable`, `*_no_delete` triggers |
| One successful payment per deal | `payments_one_success` partial unique index |
| One active payout per deal | `payouts_one_active` partial unique index |
| One open dispute per deal | `disputes_one_open` partial unique index |
| Webhook events processed once | unique `(provider, event_id)` on `provider_events` |
| Ledger and audit log are append-only | `ledger_no_update`/`ledger_no_delete`, `audit_logs_no_update`/`audit_logs_no_delete` |

The integration tests check several of these directly by attempting the forbidden write
(`apps/api/test/payments.test.ts`, `deals.test.ts`).

## Test database

Tests use `TEST_DATABASE_URL` (default `postgres://cm:cm@localhost:5432/creator_marketplace_test`).
Each test file resets and migrates it once, and files run serially.

## Local setup

```
createuser -s cm && psql -c "ALTER USER cm PASSWORD 'cm'"
createdb -O cm creator_marketplace
createdb -O cm creator_marketplace_test
```
