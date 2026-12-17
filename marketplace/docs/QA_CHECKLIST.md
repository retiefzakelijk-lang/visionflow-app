# QA checklist

Run before every release candidate. Automated items point at the test that covers them, and
manual items need a person to check them on a device.

```
pnpm lint && pnpm typecheck && pnpm test      # from marketplace/
```

## 1. Automated coverage of spec §27

| Scenario | Test |
| --- | --- |
| **Offers** | |
| Business sends offer; creator accepts current version | `api/test/e2e-flow.test.ts` |
| Counter makes the old version unacceptable | `api/test/deals.test.ts` › only the counterparty can accept |
| Expired offer cannot be accepted | `deals.test.ts` › expired offers |
| User cannot accept own offer | `deals.test.ts` › only the counterparty can accept |
| Agreed terms immutable | `deals.test.ts` › agreed terms are immutable |
| **Pricing** | |
| Fee per mode, rounding, tax line only when configured | `shared/test/fees.test.ts` |
| Promotion per side and expiry | `deals.test.ts` › promotions |
| Client cannot tamper with total | `payments.test.ts` › rejects a client total… |
| **Payments** | |
| Duplicate checkout is idempotent | `payments.test.ts` |
| Failed payment does not fund deal | `payments.test.ts` |
| Client redirect alone does not confirm | `payments.test.ts` |
| Valid webhook confirms; duplicate processed once | `payments.test.ts` |
| Invalid, missing or stale signature rejected | `payments.test.ts` |
| Amount mismatch rejected | `payments.test.ts` |
| Refund writes ledger without deleting payment | `payments.test.ts` |
| Payout failure visible and retryable | `payments.test.ts` |
| Ledger and audit append-only | `payments.test.ts` |
| **Content** | |
| No submission before funding | `deals.test.ts` |
| File type and size validation (magic bytes) | `deals.test.ts` |
| New submission creates a new version; revision limit | `deals.test.ts` |
| Cannot approve content from another deal | `deals.test.ts` |
| Posted versus UGC-only requirements | `deals.test.ts`, `e2e-flow.test.ts` |
| **Permissions** | |
| Business cannot see another business's deal | `deals.test.ts` |
| Creator cannot read another creator's private documents | `deals.test.ts` |
| Support cannot refund | `deals.test.ts` |
| Non-staff blocked from admin; admin without MFA blocked | `deals.test.ts`, `auth.test.ts` |
| Suspended user cannot create offers | `deals.test.ts` |
| Staff actions audited | `deals.test.ts` |
| **Disputes** | |
| Dispute freezes payout; both parties notified; resolution logged | `deals.test.ts` |
| No automated resolution | By design: resolution is only via `POST /v1/admin/disputes/:id/resolve` (staff with `disputes.manage`) |
| **Auth** | |
| OTP attempt limit, login lockout, refresh rotation and reuse detection, reset revokes sessions | `auth.test.ts` |

## 2. Manual: the demo flow (spec §29)

Run `pnpm --filter @cm/api db:reset`, start the API, the admin console and the mobile app.

- [ ] 1. Business registers, verifies email (code in `outbound_messages`), completes profile.
- [ ] 2. Creator registers, adds social account, 3 portfolio items, a package, submits.
- [ ] 3. Admin signs in with TOTP and approves the creator. The creator sees "Active".
- [ ] 4. The business finds the creator through filters. Metrics show "Creator provided" and no
      verified badge.
- [ ] 5. Business sends an offer from a package. The quote preview shows the fee line.
- [ ] 6. The creator sees their net payout and counters. The business sees the new version.
- [ ] 7. The business accepts. Both sides see identical agreed terms.
- [ ] 8. Checkout shows the "Sandbox" label and the breakdown. The hosted sandbox page opens.
- [ ] 9. Before paying, return to the app: it shows "Confirming…", **not** paid. Pay on the
      sandbox page: the deal becomes funded only after the webhook.
- [ ] 10. The creator starts work and uploads a video.
- [ ] 11. The business requests changes using checklist items. The creator resubmits (v2). The
      business approves.
- [ ] 12. The creator submits the live post URL with a screenshot, and the business confirms
      it. For a UGC-only deal, check that no post step appears.
- [ ] 13. Admin opens the deal: timeline, payment, ledger and audit entries are present.
- [ ] 14. Admin starts the payout (typed reason and confirmation) and settles it in the sandbox.
- [ ] 15. Both sides see "Completed", the history and the earnings. Rating works.

## 3. Manual: failure paths

- [ ] Sandbox "Fail" and "Cancel" leave the deal awaiting payment, and a retry works.
- [ ] With `PAYMENT_PROVIDER=none`, checkout shows "temporarily unavailable" and nothing is
      marked paid.
- [ ] Opening a dispute freezes payout. The admin resolves it with a target status, and both
      sides are notified.
- [ ] A suspended user is blocked with a clear message.
- [ ] Losing the network mid-upload shows a retry. Expired signed URLs are refreshed.
- [ ] After 15 minutes idle, the session refreshes silently. Reusing a refresh token signs out.

## 4. Manual: app quality bar (spec §28)

- [ ] Every screen has loading, empty and error states with clear next steps.
- [ ] Touch targets are at least 44 pt. Dynamic Type at the largest size does not clip key
      actions.
- [ ] VoiceOver and TalkBack labels exist on icons, chips and inputs.
- [ ] Colour contrast is AA. Status is never conveyed by colour alone.
- [ ] Sample records show "Sample". No emoji icons. No placeholder lorem ipsum.
- [ ] Amounts always show "AED" with two decimals, and match the server.
- [ ] Layout uses logical start/end. Check a mirrored layout with RTL forced on.
- [ ] Cold start under 3 seconds on a mid-range Android device. Lists scroll smoothly with 100
      items.

## 5. Security spot checks

- [ ] No secrets in `apps/mobile` or the admin client bundle
      (`grep -r "SECRET\|sk_" apps/*/dist .next`).
- [ ] The API refuses to boot with `NODE_ENV=production` and `PAYMENT_PROVIDER=mock`, or with
      `ADMIN_MFA_REQUIRED=false`.
- [ ] The seed refuses `NODE_ENV=production`.
- [ ] Private uploads return 404 for other users. Signed URLs expire.
- [ ] Admin cookies are httpOnly, Secure and SameSite=strict.
- [ ] Rate limits trigger on repeated sign-in attempts.

## 6. Manual: content checks and cash out

- Submit a version with no caption. It is declined at once with a list of what to change, and
  "Video declined" arrives in notifications and email. The revisions count does not change.
- Submit a caption with a misspelling. The report suggests the correct word, but the version is
  not blocked while `blockOnSpelling` is off.
- Use "Check before submitting". The report shows, but nothing is stored.
- Submit a profile URL as a post link. It is refused with the "open the post" message.
- Approve UGC. The creator sees "Not ready for cash out yet" with the date, and an early cash
  out is refused. After the hold, "Cash out to bank" starts the payout, and the audit log shows
  `payout.cash_out_requested`.
- Open a dispute during the hold. Cash out is refused.
- Change the hold days in Admin without a reason. The change is refused.

## 7. Manual: fees, legal verification and UAE PASS

- Agree a deal at AED 750. The business pays AED 750, the breakdown shows the 8% fee as included,
  and the creator sees AED 690.
- Register a new business. Paying is refused until the trade licence details are submitted and
  staff verify them in Admin, Legal verification. An expired licence date is refused.
- Register a new creator with a date of birth under 18. It is refused.
- A creator whose identity is still being checked cannot cash out. After staff verify it, cash
  out works.
- Opening a document in Admin writes `verification_document.viewed` to the audit log.
- With `UAEPASS_MODE=off`, no UAE PASS button shows and the verification screen says it is not
  available yet.

## 8. Manual: match assistant, recommendations, results and wallet

- [ ] Business, Discover, "Find my match": brief "We are launching a new pistachio dessert", budget 1500, Locals. Food creators with local followers come first, each with reasons and a suggested package.
- [ ] Change the target market to Expats and search again: the order changes and the reasons mention expats.
- [ ] Set the budget to 300: creators over budget show a caution and move down.
- [ ] An empty brief shows an inline error and sends nothing.
- [ ] The note under the results says the ranking follows fixed rules, and mentions AI only when an admin has turned AI brief reading on.
- [ ] Creator, Opportunities: "Recommended for you" lists businesses with reasons. "I am interested" changes to "They know you are interested" and the business gets one notification.
- [ ] Business, Discover: "Interested in working with you" lists that creator.
- [ ] Creator profile form: "Who mostly follows you?" saves, and the business sees it on the profile as the creator's own description.
- [ ] Business, Stats: one row per influencer who posted, best first. Tapping a row shows totals and each post with its source.
- [ ] Creator, Wallet: the ready amount matches the deals marked "Ready to cash out"; "Cash out" opens the deal.
- [ ] Find my match with budget 2000 and 3 influencers: a "Suggested plan" card lists who fits, the total is not above the budget, and those creators are marked "In your plan".
- [ ] Open Find my match again: "Recent searches" lists the brief; tapping it runs it again.

## 9. Manual: help assistant

- [ ] Help tab, "Ask the assistant": the suggested questions show; tapping one gets an answer with a linked help article.
- [ ] "How much commission do you take?" answers that the fee is included in the price.
- [ ] Creator: "Where is my money?" lists their own deals and amounts, matching the Wallet.
- [ ] "I want a refund" does not promise anything and shows "Talk to a person", which opens a support ticket.
- [ ] A question outside the app ("What is the weather?") gets "I do not have an answer" and the hand-over button.
- [ ] The note under the input says where answers come from, and says AI only when the admin switch is on.
- [ ] Clear the conversation with the bin icon; it stays cleared after reopening.

## 10. Security

Automated: `api/test/security.test.ts` (authenticator lockout and reuse, reset-code cap, forged
client address, staff access without an authenticator sign-in, identity documents, message
reports, link schemes, production start-up checks), `auth.test.ts`, `legal.test.ts`.

Manual, before each release to production:

- [ ] The server starts with the production environment and fails with a placeholder secret.
- [ ] `TRUST_PROXY` equals the real number of proxies; the audit log shows real client addresses.
- [ ] The API is reachable only over https; the database is not reachable from the internet.
- [ ] A staff account cannot sign in without an authenticator code.
- [ ] Everything in `docs/SECURITY.md` under "Before real customers" is done or has an owner and date.



## Sign-up verification and terms

- [ ] Sign-up is blocked without both checkboxes and without a mobile number.
- [ ] Email code, then mobile code by text message and by WhatsApp, each with a wrong code and a resend.
- [ ] A mobile number verified on one account is refused on another.
- [ ] A business without a licence upload cannot send offers; without staff verification it cannot pay.
- [ ] A creator cannot save a profile or submit without a photo.
- [ ] Checkout cannot proceed without the Payment Terms tick, and an acceptance row is stored.
- [ ] Legal documents show the draft notice until `reviewedByLawyer` is set.
- [ ] Social icons appear only for links set in Admin settings.
