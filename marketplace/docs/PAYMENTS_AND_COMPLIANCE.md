# Payments and compliance

This document explains how money moves in the product, which parts are sandbox-only, and which
decisions are deliberately left configurable because they need legal, tax or payment-partner
sign-off. Nothing in this repository is legal or tax advice.

## 1. Current status

| Area | Status |
| --- | --- |
| Payment provider | **Sandbox only** (`PAYMENT_PROVIDER=mock`). No real card is charged and no real money moves. |
| Live provider | **Not integrated.** A provider adapter (for example a marketplace/Connect-style provider available for UAE merchants) must be written against `apps/api/src/providers/payments/types.ts` and approved before launch. |
| Payouts to creators | Sandbox simulation. Real payouts depend on the provider's connected-account onboarding and KYC in the UAE. |
| Apple Pay / Google Pay | Feature-flagged off (`apple_pay`, `google_pay`). Requires a live provider plus domain and merchant verification. |
| VAT | Off by default. The tax line appears only when an administrator enables it with a rate approved by a tax adviser. |

The API refuses to start with `NODE_ENV=production` and `PAYMENT_PROVIDER=mock`. With
`PAYMENT_PROVIDER=none`, checkout shows "Payment is temporarily unavailable" and no deal can be
marked as paid.

## 2. How the money is described

The platform **does not hold funds in its own bank account** and the product copy must not say it
does. The intended model is that the regulated payment partner collects the business's payment
and releases the creator's share after the delivery conditions are met. In product copy use:
"Your payment is processed by our payment partner and released to the creator after delivery is
confirmed." Do not use "escrow" unless the chosen provider and counsel confirm that the term is
accurate for the arrangement.

## 3. Fees

All amounts are **integer minor units (fils)**. 1 AED = 100 fils. Fee calculation lives in one
function, `calculateQuote` in `packages/shared/src/fees.ts`, and **the server is the only
authority**:

- The client displays the quote returned by `GET /v1/deals/:id/checkout`.
- `POST /v1/deals/:id/checkout` must echo `expectedTotal`. The server recomputes the quote from the
  agreed price, the current fee settings and promotions. If the totals differ, it rejects the
  request with `409 QUOTE_CHANGED` and returns the new quote.
- Each checkout stores a `fee_calculations` row: a snapshot of the settings and the quote. Ledger
  entries are written from that snapshot, not from later settings.

### Fee modes (default commission 8%, allowed range 5–10%)

The default is that the fee is **included in the agreed price**: a business that agrees AED 750
pays AED 750, the platform keeps 8% (AED 60) and the creator receives AED 690. Nothing is added
at checkout. Migration `0006` sets this.

Example agreed price: AED 1,200.00 (120,000 fils).

| Mode | Business fee | Creator fee | Business pays | Creator receives | Platform revenue |
| --- | --- | --- | --- | --- | --- |
| `creator_pays_fee` (default: fee included in the price) | 0.00 | 96.00 | 1,200.00 | 1,104.00 | 96.00 |
| `business_pays_fee` | 96.00 | 0.00 | 1,296.00 | 1,200.00 | 96.00 |
| `split_fee` (50/50) | 48.00 | 48.00 | 1,248.00 | 1,152.00 | 96.00 |
| `platform_absorbs_fee` | 0.00 | 0.00 | 1,200.00 | 1,200.00 | 0.00 |

### Rounding rule

- Percentages are expressed in basis points (800 = 8%) and computed with integer (BigInt)
  arithmetic.
- `fee = round_half_up(price × bps / 10,000)`.
- With `split_fee`, the business share is `round_half_up(fee × businessShareBps / 10,000)`. The
  creator share is `fee − business share`, so the two always add up to the total fee exactly.
- Example: a price of AED 333.33 has a total fee of 26.67 (26.6664 rounded up). The business
  pays 13.34 and the creator pays 13.33.
- Tax, when enabled, is `round_half_up(business fee × rateBps / 10,000)`. It is charged on the
  platform fee the business pays and shown as its own line.
  Whether VAT applies to the fee, the creator's service or both is a decision for a tax adviser,
  and the setting exists so that decision needs no code change.

### Promotions

A promotion targets **one side** (business or creator) and has a participant cap, a per-participant
deal allowance and a start and end time. Enrolment happens when a business completes onboarding
or a creator is approved, and an advisory lock prevents the cap from being overshot.

An enrolled participant's fee is discounted to zero on their side only, for eligible deals while
the promotion runs. A redemption is recorded when the payment is confirmed. After the end time,
quotes go back to normal fees.

## 4. Payment flow

```
Business          Mobile app            API                         Provider (sandbox page)
   | agree terms        |                 |                                |
   | open checkout ---> | GET quote ----> | calculateQuote                 |
   | confirm ---------> | POST checkout   | fee snapshot, payment row,     |
   |                    | (expectedTotal, |  idempotency key  ---------->  | create session
   |                    |  idemKey)  <--- | checkoutUrl                    |
   |  pays on hosted page --------------------------------------------->   |
   |                    |                 | <--- signed webhook (HMAC) --- | payment.succeeded
   |                    |                 | verify, dedupe, amount check,  |
   |                    |                 | ledger, deal -> payment_funded |
   | returns to app --> | POST /return -> | asks provider for status       |
   |                    | poll deal  ---> | (never trusts the return)      |
```

Rules the code enforces, each covered by a test in `apps/api/test/payments.test.ts`:

1. **The return alone never confirms payment.** `POST /v1/payments/:id/return` asks the provider
   for the authoritative status. Only a verified webhook or that provider check can move a payment
   to `succeeded`.
2. **Webhook verification.** The signature is HMAC-SHA256 over `timestamp.body`, with a 300-second
   tolerance and a constant-time comparison. Invalid or stale signatures get `400` and change
   nothing.
3. **Idempotency.** Every event is stored in `provider_events`, which has a unique
   `(provider, event_id)`. A redelivered event is acknowledged as a duplicate and not processed
   again. A failed event is marked `failed` and the provider's retry reprocesses it.
4. **Amount check.** A success event whose amount differs from the stored payment is rejected and
   logged.
5. **One success per deal.** A partial unique index on `payments(deal_id)` covers the succeeded,
   partially refunded and refunded statuses.
6. **Immutable money.** Payment amounts cannot be updated, and payments, refunds and payouts
   cannot be deleted (database triggers). The ledger is append-only.

## 5. Ledger

Double-entry style postings in `ledger_entries`:

| Event | Entries |
| --- | --- |
| Payment confirmed | `business_payment` debit (total), `platform_revenue` credit (fee), `creator_payable` credit (payout), `tax_payable` credit (if any) |
| Refund succeeded | `refund` debit (amount) |
| Payout paid | `creator_payable` debit, `creator_paid` credit |

## 6. Payouts

- Only staff with the explicit `finance.payout` permission can start a payout, and the action is
  audited.
- Payout is refused in these cases:
  - while a dispute or hold is active (`PAYOUT_FROZEN`);
  - when a posted deliverable has no confirmed live post (`LIVE_POST_REQUIRED`);
  - when there is no confirmed payment (`NOT_FUNDED`);
  - when the creator's payout account is not enabled (`PAYOUT_ACCOUNT_NOT_READY`);
  - when the creator's identity is not verified by staff (`IDENTITY_VERIFICATION_REQUIRED`,
    `IDENTITY_VERIFICATION_PENDING`), while `compliance.requireCreatorIdentityForPayout` is on.
- A failed payout returns the deal to `payout_pending`, from where it can be retried. Only one
  active payout per deal is possible (partial unique index).
- **Creator cash out after a hold.** When the business approves content (or confirms the live
  post), the system moves the deal to `payout_pending` and sets `deals.payout_available_at` to
  approval time plus `payout_release.holdDays` (default 1 day). Until then the creator sees
  "Not ready for cash out yet" with the date. After it, the creator can tap "Cash out to bank"
  (`POST /deals/:id/cash-out`). That runs the same checks as a staff payout and is audited as
  `payout.cash_out_requested`. The amount is always `quote.creatorPayout` from the server.
  - Refusals: `CASH_OUT_OFF`, `NOT_READY_FOR_CASH_OUT`, `CASH_OUT_ON_HOLD`, plus every refusal
    above.
  - A dispute opened during the hold blocks cash out.
  - Changing `payout_release` needs both `settings.manage` and `finance.payout`, plus a reason.
    The change is audited with its before and after values.
  - **Before production:** confirm with the payment provider and counsel that the provider
    supports holding the funds and releasing them per deal on the platform's instruction, and
    how fast it pays a UAE IBAN. See `docs/PAYMENT_PROVIDERS_UAE.md`. Switching
    `creatorCashOut` off sends every payout back through staff.
- There is **no auto-approval** of content, and nothing is paid out without a request from staff
  or the creator. `autoApproveEnabled` is
  validated to stay `false` until the provider terms and legal terms support it. Overdue reviews
  are escalated to staff instead.

## 7. Refunds and disputes

- Refunds need `finance.refund`, a typed reason and confirmation, and cannot exceed what was paid.
  Once content delivery is under way, a full refund is only possible after the deal is put on
  hold or goes through a dispute. Before work starts (funded, in progress) or after cancellation
  it is allowed directly.
- Disputes freeze the payout and notify both parties. Resolution is a **human decision** by staff
  with `disputes.manage` (and `finance.refund` when money moves). No AI system decides a financial
  dispute. Every resolution is written to the audit log.

## 7a. Automatic content checks

- On submission the server runs `runContentChecks` (`packages/shared/src/content-checks.ts`)
  against the agreed terms. It checks the required tags, hashtags, promo code, disclosure
  text, video length, and the spelling of the caption (Hunspell en-US).
- If an objective rule fails and `content_checks.autoDeclineOnRuleFailures` is on, the version
  is stored as `auto_declined`. The creator then gets a "Video declined" notification and email
  listing what to change. This does not use one of the creator's revisions, and the deal status
  does not change. Spelling only blocks when `blockOnSpelling` is on.
- Passing versions go to the business as before. The business makes the approval decision.
- **AI advisory (optional, off by default).** With `ANTHROPIC_API_KEY` set on the server and
  `content_checks.aiAdvisory` on, Claude reads the caption and image files against the brief.
  It writes notes for the business only. Its notes never approve, decline or move money.
- **Live post verification** is not connected. The server checks that a post link has the right
  platform and the shape of a post link (`checkPostUrl`). The business still opens the link to
  confirm the post is live.

## 8. Compliance boundaries (configurable, to be confirmed by advisers)

These are stored in `platform_settings` (`legal`, `compliance`) and feature flags, so they can
change without a code change:

- **Business verification.** A business must have its trade licence verified by staff before it
  can pay (`BUSINESS_VERIFICATION_REQUIRED`, `BUSINESS_VERIFICATION_PENDING`,
  `TRADE_LICENCE_EXPIRED`), while `compliance.requireBusinessVerificationToPay` is on.
- **Creator identity and age.** Creators give their legal name, date of birth and an ID.
  Under-age sign-ups are refused (`minimumCreatorAge`, default 18). See
  `docs/UAE_LEGAL_REQUIREMENTS.md` for what is collected and why.
- **UAE advertiser permit.** Creators can upload their permit for staff review. Whether a valid
  permit is required before a creator profile can be activated is a compliance setting
  (`compliance.requirePermitForActivation`, default off), not hard-coded. Confirm the current requirements with UAE counsel before launch.
- **Advertising disclosure.** Offer terms carry `disclosureText` (default `#ad`), and the review
  checklist includes a disclosure item. Exact wording guidance needs legal review.
- **Data protection.** Private documents (permits, verification documents, evidence) are served
  only through short-lived signed URLs, and only to their owner or authorised staff. Retention
  periods need legal input.
- **Terms of service, creator agreement, privacy policy, refund policy.** Placeholders are linked
  from settings. Real documents must be supplied by counsel.

## 9. What is needed to go live

0. Answers from the payment providers to the questions in `docs/PAYMENT_PROVIDERS_UAE.md`,
   and a UAE regulatory lawyer's view on the hold-then-release flow.
1. A contract with a payment partner that supports marketplace payments and payouts in AED for
   UAE businesses and creators.
2. An adapter implementing `PaymentProvider`, with tests that mirror `payments.test.ts`.
3. Webhook endpoint registration and secret rotation procedure.
4. Payout onboarding (KYC) flow from that provider, replacing the sandbox onboarding page.
5. Legal documents, a VAT decision and a permit policy.
6. A production email and SMS provider replacing the `log` drivers.
7. Object storage with malware scanning, replacing the local disk driver. `scan_status` is
   currently `unavailable`.
