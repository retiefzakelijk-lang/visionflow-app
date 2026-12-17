# UAE legal requirements and UAE PASS

What the product collects from businesses and creators at sign-up, why, and how UAE PASS sign-in
is wired. The research below was gathered on 2026-12-17 from public sources. It is background for
a UAE lawyer, **not legal advice**. The questions at the end of this file still need a lawyer's
answer before launch.

## What the app does today

| Who | What we collect | Where | Checked by | What it blocks until verified |
|---|---|---|---|---|
| Business | Legal name, trade licence number, issuing authority, expiry date, licence copy, authorised signatory | App: Profile, Business verification | Staff, in Admin, Legal verification | Paying for a deal (`requireBusinessVerificationToPay`). Also blocked when the licence expires. |
| Business | Signatory Emirates ID or passport, TRN and VAT certificate | Same screen, optional | Staff | Nothing |
| Creator | Legal name, date of birth (18 or older), resident or visitor, Emirates ID or passport | App: Profile, Identity and licences | Staff | Payouts and cash out (`requireCreatorIdentityForPayout`) |
| Creator | Advertiser permit number, expiry and copy | Same screen | Staff, in Admin, Permit review | Profile approval, only when `requirePermitForActivation` is on (default off) |
| Creator | Trade licence or freelance permit, TRN | Same screen, optional | Staff | Nothing |

Rules the code enforces:

- Nothing is marked verified by self-submission. Only a staff decision sets it, and every decision
  and every document view is written to the audit log.
- Editing legal details sends them back to staff for a new decision.
- Documents are private files. They open only through short-lived links, for the owner and for
  staff with the `users.review` permission.
- Which checks block payments and payouts are settings in Admin, Settings, Compliance and legal.
  They default to on. Change them only on a lawyer's advice.
- The app does not decide legal questions. For example, it tells visitors that a visiting permit
  through a licensed agency is needed, but it does not judge whether a given creator is exempt.

## UAE PASS sign-in: what is built and what you must do

UAE PASS is the UAE's national digital identity app. A person signs in with it and the service
receives a stable account id and an assurance level:

- **SOP1**: unverified. Only email and mobile were confirmed.
- **SOP2 / SOP3**: verified against the person's Emirates ID.

What is built (`apps/api/src/providers/uaepass.ts`, `apps/api/src/routes/legal.ts`):

- The standard OAuth 2.0 authorization-code flow against the UAE PASS staging or production host.
- **Link**: a signed-in user links their UAE PASS account under Profile. A verified (SOP2 or SOP3)
  link can replace the ID upload for creators and the signatory ID for businesses.
- **Sign in**: only for an account that was linked first. Accounts are never matched by email, as
  the UAE PASS guidelines require. One UAE PASS account can be linked to one user only.
- Only the account id, level and name are stored. The Emirates ID number is not read or stored.
- The button appears only when the server is configured. Until then the app says UAE PASS is not
  available yet.

**It is off by default, and it has not been tested against the real UAE PASS service.** There is
no self-service route to production. To switch it on:

1. Apply to the UAE PASS onboarding team as a private service provider. They route a Dubai
   company through Digital Dubai. Expect to send your trade licence and describe the use case
   (sign-in and identity confirmation for a marketplace).
2. Sign the Service Provider Agreement.
3. Register the redirect URL: `https://<your API host>/v1/auth/uaepass/callback`.
4. Set `UAEPASS_MODE=staging` with the staging credentials they give you and test with UAE PASS
   test accounts. Fix anything their documentation differs on (endpoints are in one file).
5. Pass their staging assessment. Follow their button and branding guidelines, which we could
   not read from here.
6. Receive production credentials, set `UAEPASS_MODE=production`, and pass the production
   assessment.

UAE PASS proves the person. It does not prove a trade licence or signing authority, so the
licence upload and staff check stay.

---

# Research notes

**Method caveat.** This session's network blocked direct page fetches (docs.uaepass.ae, tamimi.com, pinsentmasons.com all failed to resolve), so nothing below was read in full. Every claim comes from web-search result summaries of the cited pages. "Official" below means the summary quoted an official domain (docs.uaepass.ae, tax.gov.ae), not that I read the page. Items marked **[memory]** come from my general knowledge and were not confirmed by any search result. This is factual background, not legal advice.

Confidence: H = official source quoted and consistent; M = reputable secondary (law firm / major newspaper) or official but partial; L = single weak source, conflicting sources, or memory only.

---

## 1. Sign in with UAE PASS

### Onboarding (private company)
| Claim | Source | Conf. |
|---|---|---|
| Four phases: Initiation → Development → Assessment → Go-live. | https://docs.uaepass.ae/getting-onboarded-with-uae-pass/onboarding-process-for-uae-pass-service-providers | H |
| Initiation: onboarding team routes you by the emirate where the company is registered; you fill in questionnaires per feature and they review your use cases; non-standard use cases need extra review. | https://docs.uaepass.ae/getting-onboarded-with-uae-pass/onboarding-process-for-uae-pass-service-providers/initiation-phase | H |
| Development: private entities sign a Service Provider Agreement (SPA); government entities sign an MOU. Build on staging, then tell the UAE PASS team to schedule the staging assessment. | https://docs.uaepass.ae/getting-onboarded-with-uae-pass/onboarding-process-for-uae-pass-service-providers/development-phase | H |
| Go-live: production credentials issued after assessment; a production assessment follows; service-desk credentials given for post-go-live incidents. Client credentials are only shared after the use case is approved. No self-service route to production. | https://docs.uaepass.ae/getting-onboarded-with-uae-pass/onboarding-process-for-uae-pass-service-providers/go-live-phase ; https://mecanik.dev/en/posts/uae-pass-integration/ | H / M |
| A valid UAE trade licence is needed to join as a private service provider. | https://mecanik.dev/en/posts/uae-pass-integration/ (third-party blog only) | L |
| An NDA is required. | **Not found in any source.** The documented agreement is the SPA. | unverified |
| Who runs it: UAE PASS is operated by TDRA with Digital Dubai and Abu Dhabi's digital authority; routing by emirate suggests a Dubai company is handled via Digital Dubai. | [memory] + initiation-phase page above | L |

### Protocol
| Claim | Source | Conf. |
|---|---|---|
| OAuth2 authorization-code flow. Staging authorize: `GET https://stg-id.uaepass.ae/idshub/authorize` with `response_type=code`, `client_id`, `scope=urn:uae:digitalid:profile:general`, `state`, `redirect_uri`, `acr_values`, optional `ui_locales=en`. | https://docs.uaepass.ae/feature-guides/authentication/web-application/1.-obtaining-the-oauth2-access-code | H |
| Staging token: `POST https://stg-id.uaepass.ae/idshub/token`. | https://docs.uaepass.ae/feature-guides/authentication/web-application/2.-obtaining-the-access-token | H |
| User info endpoint is step 3 (`/idshub/userinfo`, bearer token). | https://docs.uaepass.ae/feature-guides/authentication/web-application/3.-obtaining-authenticated-user-information-from-the-access-token (path [memory]) | M |
| Production host is `id.uaepass.ae` with the same paths. | [memory]; endpoints page https://docs.uaepass.ae/feature-guides/authentication/web-application/endpoints not read | L |
| Web `acr_values`: `urn:safelayer:tws:policies:authentication:level:low`. Mobile app-to-app: `urn:digitalid:authentication:flow:mobileondevice` (same in staging and production); fall back to the web value if the UAE PASS app is not installed. | https://docs.uaepass.ae/faq/common-integration-issues ; https://docs.uaepass.ae/feature-guides/authentication/mobile-application/guide/api | H |
| App schemes `uaepass://` (prod) and `uaepassstg://` (staging). | https://mecanik.dev/en/posts/uae-pass-integration/ | L |
| Public staging client id `sandbox_stage` (staging only, never production). Secret is commonly also `sandbox_stage`. | https://docs.uaepass.ae/feature-guides/authentication/web-application/1.-obtaining-the-oauth2-access-code (id) ; secret [memory] | H / L |
| `redirect_uri` must be pre-registered with UAE PASS. | same page | H |

### Attributes returned
| Claim | Source | Conf. |
|---|---|---|
| `uuid` returned for all account types; must be stored after registration/linking and is the linking key. | https://docs.uaepass.ae/resources/attributes-list ; https://docs.uaepass.ae/guidelines/use-case-guidelines/standard-implementation-guidelines | H |
| `idn` (Emirates ID number) only for SOP2 and SOP3. | https://docs.uaepass.ae/resources/attributes-list | H |
| `userType` = level of assurance (SOP1/SOP2/SOP3). | same | H |
| `nationalityEN`: the docs are internally inconsistent (SOP2+3 in one place, SOP3 only in another). | same | M (conflict) |
| Other fields: `sub`, `fullnameEN`, `fullnameAR`, `firstnameEN`, `lastnameEN`, `gender`, `mobile`, `email`, `idType`, `titleEN`. SOP1 sample has names but no `idn`/nationality. | attributes-list snippet (partial) + [memory] | M |

### Account levels
| Level | Meaning | Source | Conf. |
|---|---|---|---|
| SOP1 | Basic, **unverified**; only email and mobile confirmed by OTP; no signing. | https://docs.uaepass.ae/quick-start-guide-uae-pass-staging-environment/user-account-types | H |
| SOP2 | Advanced, verified against Emirates ID; advanced signature with PIN. | same ; https://docs.trinsic.id/docs/uae-pass | H / M |
| SOP3 | Qualified, verified with Emirates ID plus biometrics (face/finger); qualified signature. | https://docs.trinsic.id/docs/uae-pass (official page truncated) | M |

### Rules to design for
| Claim | Source | Conf. |
|---|---|---|
| "Sign in / Sign up with UAE PASS" flows must not be merged with the local login/registration flow. | https://docs.uaepass.ae/guidelines/use-case-guidelines/standard-implementation-guidelines | H |
| Linking identifier must be unique and verified; email alone is not recommended; use `uuid`, plus Emirates ID for SOP2/SOP3. | same | H |
| Do not link verified local accounts to unverified (SOP1) UAE PASS accounts; cross-level linking is "less recommended". Manual linking requires the user to enter local credentials. | https://docs.uaepass.ae/feature-guides/authentication/user-linking/corporate-account ; https://docs.uaepass.ae/feature-guides/authentication/user-linking/manual-linking | H |
| An explicit rule that the service must show a specific message to SOP1 users. | Not found in search results. Practical reading: decide per use case whether SOP1 is accepted; for KYC, require SOP2/SOP3. | unverified |
| Button/brand guidelines exist under design guidelines; exact specs not retrieved. | https://docs.uaepass.ae/guidelines/design-guidelines/account-linking-guidelines | L (not read) |
| No separate corporate UAE PASS identity. "Corporate account" in the docs is a linking pattern: an individual's SOP2/SOP3 account is linked to a company profile held by the service provider. | https://docs.uaepass.ae/feature-guides/authentication/user-linking/corporate-account ; third-party guides | M |

**Implication:** UAE PASS proves the *person* (and gives Emirates ID number at SOP2/3). It does not prove the trade licence or signing authority; those still need document upload and a check.

---

## 2. Creator / influencer rules

| Claim | Source | Conf. |
|---|---|---|
| Advertiser Permit announced by UAE Media Council on 30 July 2025. | https://www.thenationalnews.com/news/uae/2025/07/30/uae-social-media-advertiser-permit | M |
| Mandatory from 1 February 2026 (transition ended 31 January 2026 after an extension). | https://gulfnews.com/uae/new-uae-law-advertiser-permit-now-mandatory-for-influencers-and-creators-for-social-media-1.500427938 ; https://www.pinsentmasons.com/out-law/news/uae-influencer-licence-deadline-looms | M |
| Regulator: National Media Authority (NMA) replaced the Media Council in December 2025. Many sources still say Media Council; decree text not found. | Pinsent Masons link above | M |
| Applies to anyone posting advertising on social media, paid or unpaid (including gifted product). | https://www.emirates247.com/uae-guide/uae-advertiser-permit-how-to-get-your-content-creator-licence-in-2026/3143 and secondary guides | M |
| Fee: free for first 3 years for citizens/residents, then AED 1,000 per year. Validity: 1 year, renewable. | https://gulfnews.com/living-in-uae/telephone-internet/advertiser-permit-uae-who-needs-it-and-how-to-apply-online-1.500278441 ; https://www.tamimi.com/law-update/technology-edition/articles/uae-introduces-mandatory-advertiser-permit-for-content-creators/ | M |
| Visitors: 3-month permit, AED 500, renewable once, obtained through a licensed UAE advertising/talent agency. | Pinsent Masons ; https://gulfnews.com/uae/what-visiting-influencers-need-to-know-before-promoting-brands-in-the-uae-1.500618704 | M |
| Requirements: age 18+, good-conduct certificate, and a trade or freelance licence covering electronic media activity. | Gulf News "who needs it" link above | M |
| Trade licence must be held by one individual personally (sole establishment, mainland or free zone); companies cannot hold the permit. A company publishing ads may need a separate media licence. | https://www.tamimi.com/law-update/the-technology-issue-2026/articles/uae-advertiser-permit-applicability-for-sole-establishments-only-part-2/ | M |
| Exemptions: owners promoting their own business on their own account; under-18s doing educational, sport, cultural or awareness content. | Tamimi first article ; Gulf News | M |
| Permit holders must show the permit number on their profile and follow the 20 content standards. | Gulf News / Tamimi | M |
| Businesses: the regulator "called on" companies to engage only permitted individuals; companies do not need a permit for their own channels. A specific fine on a brand for hiring an unpermitted creator was **not found**. | https://www.khaleejtimes.com/uae/advertiser-permits-content-creators ; Gulf News | M / unverified |
| Penalties under Cabinet Resolution 42 of 2025 (in force 29 May 2025): advertising without a permit = warning, then AED 20,000, then AED 50,000, doubling on repeats; content breaches up to AED 1,000,000. | https://www.twobirds.com/en/insights/2025/united-arab-emirates/a-game-enhancer,-not-a-game-changer-key-takeaways-on-the-new-uae-media-law-penalties ; https://gulfnews.com/living-in-uae/telephone-internet/what-fines-influencers-and-content-creators-face-under-uae-media-law-1.500418948 | M (figures vary slightly by source) |
| Legal base: Federal Decree-Law 55 of 2023 on Media Regulation and its executive regulation; the Advertiser Permit sits under it. | Tamimi ; Bird & Bird | M |
| Older regime: NMC e-media licence (2018, about AED 15,000 per year) is superseded for individuals by the Advertiser Permit. | [memory] | L |
| Disclosure: clear labels such as #ad / #paid_ad are accepted; vague wording ("in cooperation with") is not; video needs spoken disclosure; every paid item including stories. | https://cms.law/en/are/legal-updates/UAE-National-Media-Council-issues-new-advertising-guidance-including-rules-for-social-media-influencers-to-abide-with-when-posting-sponsored-conten (2018 guide, still cited) ; https://u.ae/-/media/Media/Media-In-UAE/NMC-AD-Guide-EN-PDF-presntation.ashx | M |
| Abu Dhabi: ADDED requires its own influencer licence (about AED 1,250 individual, AED 5,000 company; fines AED 3,000–10,000) on top of the federal permit. | https://gulfbusiness.com/en/2024/industry/abudhabi-social-media-influencer-license-deadline ; https://bayut.com/mybayut/social-media-influencer-licence-abu-dhabi | M-L |
| Dubai: no separate emirate-level influencer licence found; a Dubai (DET or free zone) trade/freelance licence plus the federal permit. | secondary guides | L |

---

## 3. What to collect at sign-up (common practice, not a statutory list)

No official source prescribes a KYC list for an unregulated marketplace. If payments are handled by a licensed payment provider, that provider's KYB/KYC list governs. The lists below are the items the rules above make relevant.

**Business**
- Legal name and trading name; trade licence number, issuing authority (DET / named free zone / other emirate), expiry date, licence copy.
- Authorised signatory: name, Emirates ID (or passport), proof of authority if not named on the licence (power of attorney / MOA). UAE PASS SOP2/3 login covers the identity part.
- TRN and VAT certificate if VAT-registered (needed to issue valid tax invoices).
- Corporate tax registration number: optional. UBO details: usually only required if you or your payment provider have AML obligations.
- Billing address, contact email and phone.

**Creator**
- Identity: UAE PASS SOP2/3 (gives Emirates ID number), or Emirates ID copy, or passport plus residence visa; visitors: passport plus agency details.
- Date of birth (18+).
- Advertiser Permit number and expiry (visitor permit plus sponsoring agency for non-residents).
- Trade / freelance licence number, authority, expiry (the permit presupposes one).
- Bank IBAN in the creator's own name or their sole establishment's name.
- TRN if VAT-registered.
- Social handles (permit number should appear on the profile).

---

## 4. Data protection, VAT, e-invoicing

| Claim | Source | Conf. |
|---|---|---|
| Federal Decree-Law 45 of 2021 (PDPL) is in force for onshore UAE; executive regulations were still not issued per 2026 sources, so enforcement detail and fines are unsettled. | https://chambers.com/practice-guides/guides/data-protection-privacy-2026/uae/trends-and-developments | M |
| A new UAE Artificial Intelligence and Data Authority was approved in June 2026 and takes over the Data Office role. | https://www.morganlewis.com/pubs/2026/06/uae-establishes-federal-authority-for-artificial-intelligence-and-data | M |
| DIFC and ADGM are outside the PDPL and have their own data laws. | Chambers link above | M |
| VAT registration is mandatory above AED 375,000 of taxable supplies in 12 months (or expected in next 30 days); voluntary from AED 187,500; apply within 30 days. | https://tax.gov.ae/en/taxes/Vat/Vat.Topics/registration.for.vat.aspx | H |
| Standard VAT rate 5%; applies to the platform's commission once the platform is registered. Whether VAT is on the commission only or on the full campaign price depends on whether the platform acts as disclosed agent or as principal. | [memory]; not confirmed by search | L |
| Corporate tax: individuals must register once business turnover exceeds AED 1 million in a calendar year; small business relief (revenue up to AED 3 million) does not remove the registration duty; sources conflict on whether relief ends 2026 or later. | https://tax.gov.ae/en/media.centre/news/fta.urges.natural.persons.to.promptly.register.for.corporate.tax.before.the.end.of.march.2025.aspx ; https://gulfnews.com/business/uae-corporate-tax-key-deadlines-thresholds-and-filing-rules-businesses-need-to-know-1.500668857 | H / M |
| E-invoicing: pilot from 1 July 2026; revenue ≥ AED 50m appoint an accredited provider by 30 Oct 2026 and go live 1 Jan 2027; below AED 50m appoint by 31 Mar 2027 and go live 1 Jul 2027; AED 5,000 per month penalty. | https://kpmg.com/us/en/taxnewsflash/news/2026/07/tnf-uae-phased-implementation-of-e-invoicing-beginning-january-1-2027.html ; https://www.zawya.com/en/economy/uae-fta-sets-2027-e-invoicing-deadlines-based-on-business-revenues-1439068 | M |

---

## For a UAE lawyer / tax adviser to confirm
1. Whether the marketplace itself needs a media or advertising-agency licence (it intermediates advertising), and the right trade-licence activity.
2. Whether a brand or platform is liable for engaging a creator without a permit, and whether the platform must block unpermitted creators.
3. Whether unpaid/barter creators on the platform also need the permit (sources say yes).
4. Whether holding creator payouts makes the platform a regulated payment service (Central Bank), or whether a licensed payment partner is needed; resulting AML/KYC/UBO duties.
5. VAT treatment: agent versus principal, VAT on the commission versus the whole fee, tax-invoice wording, e-invoicing start date for the company.
6. PDPL: lawful basis and retention for Emirates ID copies, data residency / cross-border hosting, current status of the executive regulations.
7. Minors: whether to bar under-18 creators entirely.
8. Abu Dhabi-based creators: ADDED licence in addition to the federal permit.
9. Current regulator name and portal (NMA versus Media Council) and current fee/validity.
10. UAE PASS SPA terms: permitted use of `idn`, storage rules, SOP1 handling, button branding.


## Sign-up verification and terms (added 2026-12-17)

What the app enforces:

- Email code and mobile code (text message or WhatsApp) at sign-up. Offers need a verified mobile number.
- Businesses must submit a trade licence, licence number and signatory before sending offers, and staff must verify it before paying.
- Creators must have a profile photo before submitting, and identity (UAE PASS, Emirates ID or passport) verified by staff before payout. Payouts go only to the verified name.
- Sign-up needs two ticks: Terms and Privacy, and the role rules (Creator Rules or Business Rules). Checkout needs the Payment Terms tick. Every acceptance is stored with version, time and IP in `terms_acceptances`.

What is still open (needs the owner or a provider):

- Real SMS and WhatsApp delivery. The current `LogPhoneProvider` only logs codes. A provider account is needed, with a registered UAE sender ID for SMS and an approved template for WhatsApp.
- UAE PASS stays off until Telecommunications and Digital Government Regulatory Authority (TDRA) credentials are issued.
- The texts in `packages/shared/src/legal-docs.ts` are drafts. A UAE lawyer must review them and company details must be filled in under Admin settings, then `reviewedByLawyer` set. Until then the apps show a draft notice.

## Automatic checks and cost control (added 2026-12-17)

- **Email only at launch.** Phone verification is built but off (`compliance.requirePhoneVerification` = false). Turn it on in Admin settings after a messaging provider is connected.
- **Trade licence auto-check.** `LicenceCheckProvider` (`apps/api/src/providers/licence-check.ts`) looks a licence up and `compareLicence` compares status, expiry and trade name with what the business declared. A full match verifies the business with a system audit entry. A mismatch, an unknown licence, an uncovered emirate or a service error leaves the business in the staff queue with the reasons audited. It never rejects. No lookup service is connected yet (`NoLicenceCheck`), so every licence goes to staff until a vendor contract exists and an adapter is written against its real API.
- **Keeping identity checks cheap.** Order of use: (1) UAE PASS, free, once credentials are issued; (2) identity document upload with staff review, no per check fee; (3) a paid automatic ID and face check only when staff cannot decide, or for high value payouts. Paid checks cost roughly USD 0.33 each at one vendor (Didit), so cost scales with flagged cases only.
- **Privacy notice** now names face and ID check data, automatic checks that never reject alone, and a retention period that a lawyer must set.
