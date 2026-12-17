# UAE payment providers: hold, release and next-day payout

This file records what the public documentation of five UAE-capable payment providers says about
the flow the product needs. It also holds the questions to send them. **Nobody has contacted the
providers yet.** The answers below come from public pages only. Send the email at the end of this
file and record their written answers here before choosing a provider.

The flow we need:

1. A business pays for a deal. The **provider** holds the money. The platform never holds it
   (see `PAYMENTS_AND_COMPLIANCE.md` section 2).
2. Our checks and the business approve the content and the live post.
3. After a short hold (`payout_release.holdDays`, default 1 day) the creator taps "Cash out".
   The platform tells the provider to pay that deal's creator amount to the creator's UAE IBAN.
4. If the content is never approved, the business can be refunded from the held funds.

---

**Date checked:** 2026-12-17
**Method and limits:** Web search only. Direct page fetching was blocked in this session: `docs.stripe.com` and `developers.tap.company` would not resolve, so no other doc host was tried. Every claim below comes from search-engine extracts of the cited official pages, not from reading the full page. Quotes may be cut short. Please re-read each linked page before signing anything. "Not found in public docs" means the search did not surface it. It does not prove the feature is missing.

**Use case:** A business pays for influencer content. The provider (not the platform) holds the money until the platform's video verification approves the content. The money is then paid to the creator's UAE IBAN, ideally the next day.

## Summary table

| Provider | Q1 Hold / manual release | Q2 Pay individual creators to UAE IBAN | Q3 Payout speed / fees to UAE bank |
|---|---|---|---|
| **Stripe Connect (UAE)** | Yes in general: separate charges & transfers plus manual payouts. Max hold is **90 days** for non-US/non-Thai accounts. For a UAE platform, Stripe's UAE help page allows only Custom UAE accounts with destination charges or SCT. Custom accounts are now deprecated. *Confidence: medium* | **No for unlicensed individuals.** UAE connected accounts must provide a UAE trade licence or freelancer permit. *High* | **T+5 business days**, first payout +7 days, AED only, min AED 20. Instant payouts go to debit cards only. *High* |
| **Checkout.com Platforms** | Yes: pending→available balances, per-sub-entity payout schedules or on-demand payouts, reserve rules (Full accounts). Max hold duration: not found. *Medium* | Docs support "sole trader" sub-entities in general. A reseller page says UAE terms exclude sole traders. UAE-specific rules not found. *Low* | Not found in public docs for UAE. Fees are set in the merchant agreement. *Low* |
| **Tap Payments (Marketplace)** | Split to "destinations" and a wallet → bank payout, gated by Tap's KYC. Not found: a platform-controlled hold or release, and a maximum hold. *Low* | Each "retailer" must pass Tap KYC before receiving funds. Whether individuals without a licence qualify: not found. Tap's blog says a UAE licence is needed to accept payments. *Low* | Official UAE page: settled "for free … automatically". Day count not found officially. Third parties say T+2 to T+5. *Low* |
| **Network International (N-Genius)** | Not found in public docs. N-Genius has PayFac order fields (sub-merchant ID) and a separately enabled Payouts API. No split or hold product was found. *Low* | Payouts API pays to bank accounts or cards. Not found: individuals, KYC of recipients, UAE IBAN specifics. *Low* | Not found in public docs. *—* |
| **Telr (Telr Split)** | Splits at payment time, then sub-merchant payouts on a **weekly / monthly / same-as-merchant** interval. Not found: platform-triggered release per item, or a maximum hold. *Medium* | UAE only, AED only, UAE bank accounts only. Beneficiaries go through Telr's "KYC Application", which (per search extract) asks for a **UAE trade licence**, ID and bank confirmation. This likely excludes unlicensed individuals. *Medium* | Interval is weekly or monthly, not next-day. Payout fees are deducted from the primary merchant's settlement. Amounts not found. *Medium* |

**Bottom line:** None of the five publicly documents the full flow: provider-held funds released per job by the platform, paid next day to an **unlicensed individual's** UAE IBAN. The blocker is the same everywhere: UAE onboarding generally expects a **trade licence or freelancer permit** from the payee.

---

## 1. Stripe Connect (UAE)

**Platform availability for a UAE company**
- Stripe is live in the UAE. The Connect guide lists the UAE among supported locations. https://docs.stripe.com/docs/connect/explore-connect-guide
- From the UAE Connect help page (per search extract):
  - UAE platforms can use only **Custom** connected accounts based in the UAE.
  - Those accounts work only with **destination charges or separate charges and transfers**.
  - Destination charges with `on_behalf_of` are not supported for UAE platforms.
  - Foreign platforms with UAE accounts are limited to direct charges, or destination charges with `on_behalf_of`.
  - Some configurations need Stripe sales.

  https://support.stripe.com/questions/connect-availability-in-the-uae
- The two search extracts of that page disagreed on wording, so re-read it.
- Stripe's docs say Custom accounts are deprecated for new integrations. So whether a new UAE platform can get this setup **must be confirmed with Stripe**. https://docs.stripe.com/connect/custom-accounts

**Q1 Hold / release**
- With separate charges and transfers, the platform charges first and transfers later, in one or more transfers up to the charge amount. https://docs.stripe.com/connect/separate-charges-and-transfers
- Manual payouts must happen within a country-based time limit: **US 2 years, Thailand 10 days, all other countries 90 days**. https://docs.stripe.com/connect/manual-payouts
- Stripe recommends SCT only when the platform accepts liability for negative balances. https://docs.stripe.com/connect/separate-charges-and-transfers
- Two ways to hold the money:
  - Keep it in the platform balance until approval, then transfer.
  - Transfer at once and keep the connected account on manual payouts.

  In both cases the money sits in Stripe balances, not in the platform's bank account.

**Q2 Individuals / KYC**
- Connected account holders in the UAE must supply a **valid UAE trade licence**. Stripe does **not** support unlicensed individuals. https://support.stripe.com/questions/connect-availability-in-the-uae
- Account activation requirements:
  - Passport for everyone.
  - Emirates ID for UAE/GCC nationals.
  - Residence visa for non-GCC residents.
  - A trade licence or freelancer permit.

  https://support.stripe.com/questions/uae-account-activation-requirements
- Stripe does the KYC.
- **Global Payouts** can pay UAE bank accounts (`ae_bank_account`, added Jan 2026). https://docs.stripe.com/changelog/clover/2026-01-28/cross-border-payouts-new-countries
  - But senders must be US or UK businesses. https://docs.stripe.com/global-payouts
  - So this does not help a UAE-registered platform.

**Q3 Speed / fees**
- UAE accounts get payouts on a **T+5 business day** schedule. The first payout is delayed **7 days**. Payouts are AED only, to UAE banks only, minimum **AED 20**. https://support.stripe.com/questions/payouts-for-uae-accounts
- UAE holidays delay payouts. https://support.stripe.com/questions/holidays-and-payouts-in-the-uae
- Only supported UAE banks can receive payouts. https://support.stripe.com/questions/supported-banks-in-the-uae
- Instant Payouts in the UAE go to **debit cards**, not IBANs. https://docs.stripe.com/payouts/instant-payouts
- Card pricing is at https://stripe.com/ae/payments/pricing. Exact figures could not be read.
- Connect per-payout fees for UAE: not found in public docs.
- Global Payouts pricing (US/UK senders only): https://docs.stripe.com/global-payouts/pricing

**Licensing:** No Stripe statement was found on the platform's own CBUAE obligations under this setup.

## 2. Checkout.com Platforms

**Platform availability:**
- Checkout.com holds a CBUAE **Retail Payment Services licence**. https://www.checkout.com/newsroom/checkout-com-becomes-the-first-global-payments-platform-to-secure-acquiring-license-from-the-uae-central-bank
- It also has **in-principle** approval for a Stored Value Facilities licence. https://www.checkout.com/newsroom/checkout-com-uae-offering-in-principle-stored-value-facilities-licence
- UAE businesses can settle in AED. https://www.checkout.com/docs/dashboard/settlements
- A list of countries where Platforms is available: not found in public docs.

**Q1 Hold / release**
- Captured funds go to the sub-entity's **Pending** balance and get an availability date. After that they can be paid out. https://www.checkout.com/docs/platforms/for-saas/manage-sub-entity-settlements (marked Beta)
- Payout schedules can be set per sub-entity and per currency through the API and Dashboard, or paid **on demand**.
  - https://api-reference.checkout.com/tag/Payout-schedules
  - https://www.checkout.com/docs/platforms/for-payfacs/process-sub-entity-payouts/process-bank-payouts
- Reserve rules (rolling reserve %, period) exist on Full accounts, with one active at a time. https://www.checkout.com/docs/platforms/for-payfacs/manage-sub-entity-balances
- Not found in public docs:
  - Whether the platform can block payouts per transaction until approval.
  - Whether sub-entities can be prevented from requesting on-demand payouts.
  - A maximum hold duration.

**Q2 Individuals / KYC**
- Sub-entities can be a "company" or a "sole trader". For a sole trader, the platform submits the individual's name, address, contact and financial details. A sub-entity cannot receive payouts until it passes verification. https://www.checkout.com/docs/platforms/for-saas/onboard-sub-entities/collect-verification-information
- Full-account requirements vary by region. UAE-specific requirements: not found.
- A reseller page claims Checkout.com UAE terms exclude sole traders and micro-enterprises. This is not an official source and must be verified. https://kredit.ae/business/checkout-com

**Q3 Speed / fees**
- Bank-transfer settlement fees depend on the contracting entity, the bank's country and the contract. https://www.checkout.com/docs/dashboard/settlements
- A Checkout.com blog mentions up to three same-day settlements per day. This is general, not UAE-specific. https://www.checkout.com/blog/pace-matters-how-to-move-money-faster
- UAE IBAN payout timing: not found in public docs.

## 3. Tap Payments (Marketplace / Split / Destinations)

**Platform availability:**
- Tap holds a **CBUAE payment services licence**. https://blog.tap.company/central-bank-of-the-uae-awards-tap-payments-full-license-gcc
- The Marketplace product needs Tap's approval. You "need to contact Tap team to confirm if you are eligible". https://developers.tap.company/docs/marketplace-getting-started

**Q1 Hold / release**
- A charge can be split across `destinations`, each a business with a `destination_id`. The remainder goes to the marketplace.
  - https://developers.tap.company/docs/split-payments
  - https://developers.tap.company/reference/destinations
  - https://developers.tap.company/docs/marketplace-overview
- Funds go to the retailer's wallet. The retailer's payout to their bank must be activated by Tap's KYC team.
- Not found in public docs:
  - A platform API to hold or release a destination's funds after approval.
  - A maximum hold.
- Splits appear to be fixed at payment time.

**Q2 Individuals / KYC**
- "Only retailers that successfully pass the KYC verification will be activated and allowed to receive funds through payment splitting" (marketplace docs, per search extract). https://developers.tap.company/docs/marketplace-overview
- Tap's own blog says that in the UAE you cannot accept online payments without a licensed business. https://blog.tap.company/trade-license-uae
- Individuals without a licence acting as destinations: not found in public docs.

**Q3 Speed / fees**
- Official UAE help page: payments are "settled for free to your bank account automatically". No day count given. https://support.tap.company/en/support/solutions/articles/153000140304-when-are-payouts-made-to-bank-accounts-in-uae-
- Third-party sites claim different figures, all unverified:
  - T+1 to T+3, and T+5 for marketplace accounts.
  - USD settlement by default unless AED is configured.

  https://paymentgateways.ae/providers/tap-payments/

## 4. Network International (N-Genius Online)

**Platform availability:** A UAE acquirer. N-Genius Online is aimed at UAE businesses. https://network.ae/en/about-us/press-and-media/news/network-international-launches-n-genius-payment-platform-for-uae-businesses

**Q1 Hold / release:**
- Order attributes include PayFac fields: facilitator ID, 15-digit sub-merchant ID and sub-merchant MCC. These are for a scheme-registered **payment facilitator**. https://docs.ngenius-payments.com/reference/list-of-order-input-attributes
- Two-stage (authorise then capture) orders exist. https://docs.ngenius-payments.com/reference/two-stage-payments-orders
  - Card authorisations expire within days, so this is not a holding mechanism for a multi-day review.
- Not found in public docs: a marketplace split or escrow product, or held balances per seller.

**Q2 Individuals / KYC:**
- "N-Genius Payouts" is an add-on that must be enabled per account. It can pay to bank accounts, cards or saved methods, and needs a payout API key and a purpose code (e.g. COMMISSION). https://docs.ngenius-payments.com/docs/payouts
- Not found in public docs:
  - Who does recipient KYC.
  - Whether individuals are supported.
  - UAE IBAN specifics.

**Q3 Speed / fees:** Not found in public docs.

## 5. Telr (Telr Split)

**Platform availability:**
- A UAE gateway. Telr Split launched in 2023. https://telr.com/split-payments
- Telr Split is supported "**within the UAE, in AED currency and exclusively into UAE bank accounts**". https://telr.com/merchants-telr-split-agreement-terms-conditions

**Q1 Hold / release:**
- The merchant creates sub-merchants, each with a Split ID. The split type is a percentage, a flat amount or the remainder (remainder is API only). The payout interval is **weekly, monthly, or same as the primary merchant**.
  - https://docs.telr.com/reference/onboarding-submerchant
  - https://docs.telr.com/reference/multi-split-payments
- Split is not available for "Remote" transactions. https://docs.telr.com/reference/split-payment-integration-v10
- Not found in public docs:
  - Platform-triggered release per transaction after approval.
  - A maximum hold.
- General terms allow settling to a "third party recipient" as the merchant instructs. https://telr.com/terms-and-condition

**Q2 Individuals / KYC:**
- Sub-merchant onboarding creates a "KYC Application" that Telr reviews.
- Beneficiary details are bank name, account name and number, SWIFT, **IBAN**, and company type. https://docs.telr.com/reference/onboarding-submerchant
- The Split terms (per search extract) list a **UAE trade licence**, personal ID and bank confirmation. https://telr.com/merchants-telr-split-agreement-terms-conditions
- Individuals without a licence: not found in public docs, and this likely excludes them.

**Q3 Speed / fees:**
- Intervals are weekly or monthly. Payout fees are deducted from the primary merchant's settlement account. https://docs.telr.com/reference/onboarding-submerchant
- Fee amounts: not found.
- A "T+2" figure appears only on a Cashfree-hosted Telr docs site and may not apply to Telr UAE. https://telr-docs.cashfree.com/help/easy-split/faqs/faqs

## Licensing (CBUAE) note
- The CBUAE Retail Payment Services and Card Schemes Regulation says no one may provide the listed retail payment services without a licence unless exempted.
  - https://rulebook.centralbank.ae/node/1580
  - https://www.pinsentmasons.com/out-law/analysis/uae-introduces-licensing-regime-for-payment-service-providers
- The regulation has an "Exclusions" article, possibly covering commercial agents. Its text was not retrieved.
- None of the five providers' public docs state the platform's own licensing duties.
- A UAE regulatory lawyer should confirm two things: that letting a licensed provider hold the funds keeps the platform outside the licensing perimeter, and how the approve-then-release logic affects that.

## Open questions for each provider's sales team
**All providers**
1. Can a **UAE-registered** platform use your marketplace product today? Which entity contracts with us?
2. Can an **individual creator with no trade licence or freelancer permit** be onboarded as a payee? If not, is a freelancer permit enough?
3. Can we hold each payment until **our system approves the content**, then release that specific amount? What is the **maximum hold**, and what happens when it expires?
4. If the content is declined and never fixed, can we refund the business from the held funds?
5. What is the fastest payout to a UAE IBAN (T+1?), what is the cut-off time, and is it available on weekends?
6. What are the per-payout and percentage fees, any minimums, and the currency (AED vs USD)?
7. Who holds the funds legally (safeguarding)? Please confirm in writing that the platform is not holding client money for CBUAE purposes.
8. Who carries chargeback and negative-balance liability?

**Stripe:** Is SCT with Custom UAE accounts still offered to new UAE platforms, given Custom accounts are deprecated? Is there an Express or Accounts v2 alternative? Is the T+5 schedule shorter for established accounts?

**Checkout.com:** Is Platforms (Full account) offered in the UAE? Can UAE sole traders be sub-entities? Can the platform disable on-demand payouts and hold funds per transaction?

**Tap:** Can the marketplace hold a destination's funds until it releases them through the API? Do destinations need a trade licence? What is the official UAE settlement cycle for marketplace accounts?

**Network International:** Is there a marketplace or split-settlement product? Can N-Genius Payouts pay individuals' UAE IBANs from collected funds, and how fast?

**Telr:** Can a sub-merchant payout be released per transaction (not only weekly/monthly)? Can sub-merchants be individuals without a licence? What are the payout fee amounts?


---

## Draft email to send to each provider

Send this from your company address to each provider's sales or partnerships team. Add the
provider-specific questions listed above under "Open questions for each provider's sales team".

> **Subject:** Marketplace payments in the UAE: holding funds and paying creators to UAE IBANs
>
> Hello,
>
> We are building a UAE marketplace where businesses pay creators for social media content. We
> are a UAE-registered company [add trade licence details]. We expect [number] deals per month
> at an average of AED [amount].
>
> We want your platform, not us, to hold the funds. Could you confirm in writing:
>
> 1. Can a UAE-registered platform use your marketplace or split-payment product today, and
>    which of your entities would we contract with?
> 2. Can an individual creator be onboarded as a payee without a trade licence? If not, is a UAE
>    freelancer permit enough? What KYC do you collect from them?
> 3. Can we hold each payment until our platform approves the content, then release that
>    specific amount through your API? What is the longest hold, and what happens when it
>    expires?
> 4. If the content is never approved, can we refund the business from the held funds?
> 5. How fast can a released amount reach a UAE IBAN (next business day?), what is the daily
>    cut-off, and do weekends and UAE holidays delay it?
> 6. What are your fees per payment, per payout and per refund? Are there minimum amounts, and
>    do you settle in AED?
> 7. Who legally holds the funds while they wait? Does this setup mean our platform needs its
>    own Central Bank of the UAE licence?
> 8. Who carries chargeback and negative-balance liability?
>
> A sandbox account for testing would also help.
>
> Thank you,
> [Name, role, company]

## Provider answers (fill in)

| Provider | Date | Contact | Individuals without licence? | Per-deal hold and release? | Fastest IBAN payout | Fees | Notes |
|---|---|---|---|---|---|---|---|
| Stripe | | | | | | | |
| Checkout.com | | | | | | | |
| Tap Payments | | | | | | | |
| Network International | | | | | | | |
| Telr | | | | | | | |

## How the app maps to the answers

- The hold length is `payout_release.holdDays`, set in Admin, Settings, Content and cash out.
- If no provider can pay on the creator's request, switch `creatorCashOut` off. Payouts then go
  back to staff with `finance.payout`.
- If creators need a trade licence or freelancer permit, require it with the compliance setting
  before a creator can accept a paid deal.
- The new provider goes behind the existing `PaymentProvider` interface
  (`apps/api/src/providers`), with tests that mirror `apps/api/test/payments.test.ts`.
