# Security log

Dated entries from the daily hardening runs. Each entry says what was researched, what changed,
what was found but not built, and what needs a human decision.

## 2026-12-24 (run 1: sessions and passwords, NIST 800-63B-4 and OWASP)

### Researched
- NIST SP 800-63B-4, section 3.1.1: a password used alone must be at least 15 characters (8 when
  it is only one of several factors); verifiers must allow at least 64; must not impose
  composition rules; must check new passwords against a blocklist of common or breached ones;
  must not force periodic changes. <https://pages.nist.gov/800-63-4/sp800-63b/authenticators>
- OWASP Session Management Cheat Sheet: renew the session after a password change; let users
  see their active sessions (device, time) and end them remotely.
  <https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html>
- OWASP ASVS v4 chapter 3 (sessions), same topic. <https://github.com/OWASP/ASVS/blob/v4.0.3/4.0/en/0x12-V3-Session-management.md>

### Changed
- API: `POST /v1/me/sessions/list` (devices, "this device" marked), `DELETE /v1/me/sessions/:id`,
  `POST /v1/me/sessions/revoke-others`, `POST /v1/me/password` (change password while signed in).
  Changing the password needs the current one, counts wrong guesses towards the normal 8-try
  lockout, signs every other device out and returns a fresh session for this one. Both write to
  the audit log. No migration: built on `refresh_tokens`.
- Mobile: "Change password" and "Signed-in devices" screens, linked from Account under Security.
- Tests: `apps/api/test/sessions.test.ts` (8 tests, including other-account access, wrong
  current password with lockout, weak/unchanged password, foreign refresh token).

### Found, not built
- Password rules do not match NIST 800-63B-4: we require 10 characters plus a letter and a
  number (composition rule) and have no blocklist of common/breached passwords.
- The client password change does not yet send a security email ("your password was changed").
  Needs the email provider to be live to be useful.
- `describeDevice` is a coarse user-agent label; IP/location per device is not stored.

### Needs a human decision
- Password policy: move to NIST (drop the letter+number rule, add a blocklist, minimum length 12
  to 15)? This changes sign-up text and existing tests, so it was left for the owner.
- No end-to-end walk against a live API was run this time: no existing auth flow was changed
  (only new routes were added) and the existing sign-up, code and reset tests pass.

## 2026-12-24 (run 2: stack advisories, password blocklist, security email)

### Researched
- Fastify advisories: CVE-2026-33806 (body schema validation bypass through a leading space in
  Content-Type, affects 5.3.2 to 5.8.4, fixed in 5.8.5) and further bypass/crash fixes in the 5.12
  line. We run fastify 5.12.10 (pnpm-lock.yaml), so the known ones do not apply. Advisory list:
  <https://github.com/advisories/GHSA-247c-9743-5963>, <https://cna.openjsf.org/security-advisories.html>
- Node.js December 2026 security release (22.24.0, 24.24.0, 26.15.0): four high CVEs in HTTP/2
  file responses, TLS 1.2 renegotiation, bracketed IPv6 certificate matching and PEM parsing.
  This API runs on Node 22.24.0 (patched) and does not terminate TLS or serve HTTP/2 itself.
  <https://dev.to/devopsdaily/nodejs-december-2026-security-release-which-apps-the-4-high-cves-actually-hit-4i4g>
- NIST SP 800-63B-4 section 3.1.1.2: new passwords must be checked against a list of commonly used,
  expected or compromised values. <https://pages.nist.gov/800-63-4/sp800-63b/passwords>,
  <https://haveibeenpwned.com/NIST>

### Changed
- `packages/shared/src/password-blocklist.ts`: built-in blocklist (common passwords, words tied to
  the service, look-alike swaps such as P@ssw0rd2026, repeated and straight-run patterns). Enforced
  by `passwordSchema`, so sign-up, reset and change-password all reject them with a clear message.
  Existing rules (10 characters, a letter, a number) are unchanged.
- Security email "Your password was changed" after a signed-in change and after a reset
  (`services/security-mail.ts`). No code or link in it; a mail failure never undoes the change.
- Tests: `packages/shared/test/password-blocklist.test.ts`; additions in `sessions.test.ts` and
  `auth.test.ts` (weak passwords rejected on change and reset, notice sent once).
- End to end walk against a locally started API: weak sign-up rejected, sign-up, email code, phone
  code, reset, sign-in, and the notice all worked. No migration.

### Found, not built
- The built-in list is small. A full breached-password check (for example the Pwned Passwords
  range API, which sends only a 5-character hash prefix) needs an outbound call and a human
  decision on privacy wording.
- Mobile sign-up screen still shows the old password hint only; it does not mention common passwords.
- Local test setup note: a fresh machine needs the Postgres role `cm` and the two databases first.

### Needs a human decision
- Move to the NIST length rule (15 characters, no letter+number rule)? Still open from run 1.
- Allow the Pwned Passwords range lookup for new passwords?

### Run 2 follow-up (owner said "do everything that is the best")
Both open decisions from run 1 and run 2 were applied in their safest form:
- Password rule now follows NIST SP 800-63B-4: at least 15 characters, up to 128, spaces allowed,
  no letter-and-number rule, plus the blocklist. Existing accounts are unaffected (sign-in accepts
  any stored password); the new rule applies to sign-up, reset and change-password. Mobile hints
  updated to match.
- Breached-password check (`services/password-breach.ts`), setting `PASSWORD_BREACH_CHECK`,
  **default false**. When true, new passwords are checked against the Pwned Passwords range API:
  only the first 5 characters of the SHA-1 hash are sent, padded responses are used, and a service
  failure accepts the password. It sends nothing until the owner switches it on, so enabling it is
  still a privacy-notice decision. Tests: `password-breach.test.ts` (off means no request, prefix
  only, zero-count padding ignored, fail open, breached rejected on change with old password still
  working). `.env.example` updated. No new secret, no migration.
- Checks: lint, typecheck, 76 shared, 31 mobile, 162 API tests, secret scan and audit all pass.
  The sign-up, email code, phone code, reset and sign-in path is covered by the integration tests
  and was walked live earlier in this run (the later change only touched the password rule).

Needs a human decision: switch on `PASSWORD_BREACH_CHECK` in production, and add one line about it
to the privacy notice first.

## 2026-12-24 (run 3: new-device sign-in notice, account takeover warning)

### Researched
- NIST SP 800-63B-4 (final): subscribers should be told about authenticator events (new binding,
  recovery) so a takeover is noticed early. <https://pages.nist.gov/800-63-4/sp800-63b.html>
- Account-takeover guidance (new-device email as the usual first line of defence):
  <https://workos.com/blog/what-is-account-takeover>, <https://dev.to/shannonllcjp/responding-to-suspected-account-takeover-contain-verify-investigate-recover-4a85>
- The OWASP API Top 10 search returned only vendor summaries, so no new finding from it this run.
  Webhook routes were read: signature checks and idempotency (`provider_events`) are in place.

### Changed
- `POST /v1/auth/login`: when an account signs in from a device label (Android app, Chrome browser
  and so on) it has not used before, it gets the email "New sign-in to your account"
  (`sendNewDeviceEmail`). No code or link in it; mail failure never blocks sign-in; wrong
  passwords send nothing. Uses existing `refresh_tokens.user_agent`, so no migration.
  `describeDevice` moved to `src/lib/device.ts` (still exported from `routes/sessions.ts`).
- Tests (`sessions.test.ts`): one notice per new label and none for the same label with a newer
  version; none for a wrong password or a repeat device.
- Checks: lint, typecheck, 76 shared, 31 mobile, 164 API tests, secret scan and audit pass.
  No live-API walk this run; the sign-up, code, reset and sign-in path is covered by the
  integration tests, which run the full app, and only an email send was added after sign-in.

### Found, not built
- The device label is coarse, so a second browser of the same kind on another machine gives no
  notice. Storing a hashed device id or country would fix it but needs a migration and a privacy decision.
- Sign-in alerts for staff are only the audit log; staff could also be emailed.

### Needs a human decision
- None new. Reminder: the email provider must be live for these notices to reach anyone.

## 2026-12-24, owner merge (not a scheduled run)

The owner merged the scheduled runs with a parallel line of work, so do not rebuild these:
- Password rules: `lib/password-policy.ts` (length in the shared schema, common password list, name and email checks, optional Have I Been Pwned check). The duplicate `services/password-breach.ts` was removed.
- Audit log hash chain (migration 0018) and `GET /v1/admin/audit-chain`.
- Email system (migration 0019): HTML mail, retries with an idempotency key, bounce and complaint webhook (`/v1/webhooks/email`), suppression list, one-click unsubscribe.
- Sessions list, sign out others and change password stay in `routes/sessions.ts`. New-device mail stays in `services/security-mail.ts`.
- Decisions made by the owner: the product name is Zinfluence and the domain zinfluence.ae is bought. Next steps that need the owner: verify the domain in Resend, company email for UAE PASS, payment provider, hosting.

## 2026-12-25 (run 4: abuse limits on sensitive business flows, OWASP API6)

### Researched
- OWASP API Security Top 10 2023, API6 "Unrestricted access to sensitive business flows": flows
  such as creating offers or listings, or scraping profiles, need limits tied to the business
  flow, not only a global request limit. <https://owasp.github.io/blog/2023/07/03/owasp-api-top10-2023>,
  <https://blog.barracuda.com/2023/07/10/owasp-top-10-api-unrestricted-access-senstive-business-flows>
- OWASP Mobile Top 10 2024 (M1 improper credential usage), checked against the app: tokens are kept
  through `apps/mobile/src/auth/tokenStore.ts`. Search results were vendor summaries only, so no
  deeper review was done this run. <https://owasp.org/www-project-mobile-top-10/>
- Not covered this run: UAE PDPL, DMARC/BIMI, provider changelogs (next runs).

### Changed
- Per-route limits (per minute, times `ROUTE_RATE_LIMIT_SCALE`): `POST /v1/offers` 30,
  `POST /v1/campaigns` 20, `POST /v1/campaigns/:id/applications` 30, `GET /v1/creators` 120
  (scraping of creator data). Before, these only had the global 300 per minute per IP.
- Test: `apps/api/test/business-flow-limits.test.ts` (429 after the limit, other routes unaffected,
  creator browsing limited separately). It builds its own app with scale 1, because the test config
  raises route limits 1000 times.
- `docs/ARCHITECTURE.md` lists the limits. No migration, no new setting or secret.
- Checks: lint, typecheck, 76 shared, 31 mobile, 184 API tests, secret scan and audit pass.
  No auth or email change, so no live sign-up walk this run.

### Found, not built
- Limits are keyed by IP (plugin default, runs before sign-in). A per-user key would be fairer for
  shared mobile networks; it needs the limiter to run after authentication.
- `POST /v1/applications/:id/accept`, `/deals/:id/counter` and `/reports`-style flows beyond the
  ones above still use only the global limit.
- Local setup note: a fresh machine still needs the Postgres role `cm` and the two databases.

### Needs a human decision
- None.

## 2026-12-25 (run 5: finish business-flow limits, PDPL status check)

### Researched
- UAE PDPL (Federal Decree-Law 45 of 2021): a 9 November 2026 summary says the executive regulations
  are still not issued, so the breach-notification deadline (Article 9, notify the UAE Data Office)
  has no fixed number of hours yet. Consent is the default lawful basis (Article 4), people must be
  told purposes and recipients (Article 13), and processors need contracts (Articles 7, 8).
  Secondary source, so confidence is medium. <https://orentara.com/en/insights/uae-pdpl-executive-regulations-status>
- Gmail and Yahoo sender rules (SPF, DKIM, DMARC, one-click unsubscribe, spam rate): only search
  result titles were readable this run (Google's own page needed an approval nobody could give), so
  nothing new was concluded. Existing code already sends the one-click unsubscribe headers.
  <https://support.google.com/a/answer/14229414>
- Not covered: BIMI, provider changelogs (next run).

### Changed
- Per-minute limits (times `ROUTE_RATE_LIMIT_SCALE`) on the flows run 4 listed as "not built":
  `POST /v1/deals/:id/counter` 30, `/deals/:id/accept` 30, `/deals/:id/disputes` 10,
  `POST /v1/applications/:id/accept` 30, `POST /v1/support/tickets/:id/messages` 30.
- Test in `apps/api/test/business-flow-limits.test.ts`: the dispute route answers 429 after its limit,
  and accept (a different route) is not blocked by it. `docs/ARCHITECTURE.md` lists the limits.
  No migration, setting or secret.
- Checks: lint, typecheck, shared, mobile and 185 API tests, secret scan and audit pass. No auth or
  email change, so no live sign-up walk. Local setup needed the Postgres role `cm` (password `cm`)
  and databases `creator_marketplace` and `creator_marketplace_test`, created by hand.

### Found, not built
- Limits are still per IP; a per-user key would be fairer on shared mobile networks.
- A short setup script for the local role and databases would save each run a step.

### Needs a human decision
- A lawyer should set the PDPL breach-notification process and the ID-document retention period;
  the law's detail is still unsettled.

## 2026-12-25 (run 6: stack advisories, runtime guard, request timeout)

### Researched
- Fastify advisories (our lock file has 5.12.10, so all of these are already fixed here):
  CVE-2026-133326, authentication bypass when a client disconnects early while an async hook still holds the
  response (fixed 5.12.9) <https://hol.org/guard/security/cves/CVE-2026-133326-fastify-vulnerable-to-authentication-bypass-via>;
  CVE-2026-135218, memory amplification from many tiny body chunks, with request timeouts defaulting to 0
  (fixed 5.12.9) <https://hol.org/guard/security/cves/CVE-2026-135218-fastify-vulnerable-to-denial-of-service-via>;
  CVE-2026-84469, request validation skipped when a route schema is the boolean `false` (fixed 5.12.2)
  <https://everycve.com/CVE-2026-84469>. Checked: no route here uses a `false` schema, and our auth hook only
  sets `req.user` (routes enforce access themselves), so the first one could not skip a check here.
- Node.js December 2026 security release: CVE-2026-143945, `JSON.parse` memory corruption in Node 26 before
  26.15.1 (remote crash, code execution shown in a lab); Node 22 and 24 are not affected. Sandbox runs Node 22.24.0.
  <https://nodejs.org/en/blog/vulnerability/december-2026-json-parse-vulnerability>
- Not covered this run: BIMI, provider changelogs and pricing, ASVS (next runs).

### Changed
- `lib/runtime-guard.ts`: at start-up the API refuses to run in production on Node 26 before 26.15.1 or
  Fastify before 5.12.9 (development only warns). Rules are a small table to update with new advisories.
- New setting `REQUEST_TIMEOUT_MS` (default 300000, in `.env.example`): Fastify `requestTimeout` and
  `connectionTimeout` were 0, so a slow or dribbling client could hold a connection forever. Five minutes still
  allows large uploads on slow networks.
- `pnpm db:setup-local` (`tools/setup-local-db.sh`): creates the local Postgres role and two databases, safe to
  repeat (found-not-built item from runs 4 and 5).
- Tests: `runtime-guard.test.ts` (patched versions accepted; Node 26.15.0, Fastify 5.12.8 and 4.x, unreadable
  versions flagged; default timeout and a negative value rejected). No migration, no new secret.
- Checks: lint, typecheck, shared, mobile and 189 API tests, secret scan and audit pass. No auth or email
  change, so no live sign-up walk.

### Found, not built
- `package.json` engines says `node >=20`; it could be pinned to the 22 or 24 LTS line once the host is chosen.
- A CI step that runs `pnpm audit` on a schedule would catch advisories between runs.

### Needs a human decision
- When the host is picked, use Node 22 or 24 LTS, not an early Node 26 build.

## 2026-12-26 (run 7: mobile stack review, per-user rate-limit keys)

### Researched
- Expo changelog on the React Server Components flaw: only projects using experimental RSC or Server Functions
  (`react-server-dom-webpack` 19.0.0 to 19.2.1) are affected; client-only Android and iOS apps are not. This app
  does not use RSC, and the lock file has `expo-router` 6.0.24, which is newer than the patched 6.0.19 and the DoS
  fix 6.0.23. <https://expo.dev/changelog/mitigating-critical-security-vulnerability-in-react-server-components>
- OWASP Mobile Top 10 (2024) checklist for React Native fintech apps (secondary source, so treated as a prompt
  to check, not as a standard): <https://dev.to/fasthedeveloper/owasp-mobile-top-10-for-react-native-fintech-apps-a-practical-implementation-checklist-3hle>,
  <https://owasp.org/www-project-mobile-top-10/>. Checked against the code: the refresh token is kept in
  `expo-secure-store` and the access token only in memory (good, M1/M9); web keeps nothing in storage.
- Not covered this run: BIMI, UAE rules, provider changelogs and pricing, ASVS (next runs). Web search gave only
  titles for most queries, so no new advisory was found for jose or zod.

### Changed
- Rate limit counters (`server.ts`) are now per signed-in user (id from a verified token) and per IP for signed-out
  requests. Many phones share one carrier IP, so one busy user could use up everyone's limit (found-not-built from
  runs 4 and 5). Sign-up, sign-in, reset and code routes are signed-out calls, so they stay per IP and a new account
  cannot be used to get around them. No migration, setting or secret.
- Tests: `rate-limit-key.test.ts` (one user hitting the limit does not block another on the same IP; signed-out
  requests still limited per IP). `docs/ARCHITECTURE.md` updated.
- Checks: lint, typecheck, 76 shared, 31 mobile and 191 API tests, secret scan and audit pass. No change to the auth
  or email code itself, so no live sign-up walk; the integration tests cover those routes.

### Found, not built
- Mobile has no screen-capture block or app-switcher masking on payment and code screens (M6), no root or jailbreak
  signal, and no certificate pinning (M5). Pinning needs a rotation plan and a native build, so it needs a decision.
- A scheduled CI `pnpm audit` would need a workflow file in the repository root `.github`, outside `marketplace/`.
- `engines.node` is still `>=20`.

### Needs a human decision
- Whether to add certificate pinning and screen-capture protection in the mobile app before launch.

## 2026-12-26 (run 8: email authentication check)

### Researched
- Sender rules for Gmail, Yahoo and Outlook (secondary summary, so treated as a prompt to check): SPF, DKIM and a
  DMARC record (at least p=none, aligned) are needed for all mail from a domain sending 5,000 or more a day; one-click
  unsubscribe applies to marketing mail only; keep user-reported spam under 0.3%; Gmail moved from temporary 421
  deferrals to permanent 550 rejections from November 2025. <https://powerdmarc.com/bulk-email-sender-requirements/>
  The page's own dates are inconsistent, so confirm against Google's and Yahoo's sender pages before launch.
- Already in place and checked: one-click unsubscribe headers on product news, signed bounce and complaint webhook,
  suppression list (migration 0019). Resend webhook search returned only titles, so no new Resend change was found.
- Not covered this run: BIMI, UAE rules, provider pricing, ASVS (next runs).

### Changed
- `lib/email-dns.ts` and `pnpm --filter @cm/api email:check-dns <domain> [selector]`: reads public SPF, DKIM and DMARC
  records and reports missing or unsafe setups (SPF +all or ?all, two records, over 10 lookups, no DMARC, p=none,
  no report address, empty DKIM key). Sends nothing. Documented in `docs/SECURITY.md`. No migration, setting or secret.
- Tests: `email-dns.test.ts` (9, with negative cases and a check that bad domains and selectors make no DNS query).
- Checks: lint, typecheck, 76 shared, 31 mobile and 200 API tests, secret scan and audit pass. No auth or email send
  code changed, so no live sign-up walk. Local setup needed `pnpm db:setup-local` first.

### Found, not built
- DMARC lookup does not fall back to the parent domain when the sending domain is a subdomain.
- DMARC aggregate reports (rua) need a mailbox or a reporting service; nothing reads them yet.

### Needs a human decision
- Pick the sending domain and publish SPF, DKIM and DMARC for it, then run the check. Start with p=none and move to
  quarantine or reject once reports look clean.

## 2026-12-26 (run 9: DMARC parent-domain fallback, BIMI and PDPL review)

### Researched
- BIMI (logo in the inbox): Gmail shows a verified logo only with DMARC at quarantine or reject (not none) plus a
  VMC or CMC certificate, which costs money. Web search returned only titles, so details are unchecked. Examples:
  <https://www.encryptionconsulting.com/bimi-with-vmc-and-cmc/>, <https://dmarcguard.io/blog/bimi-dmarc-requirements/>.
  Conclusion: not before DMARC is enforced and the sending domain is chosen; it needs a paid certificate.
- UAE PDPL: titles suggest the Executive Regulations were still not issued in 2026, so breach-notification timing
  and similar details stay open. Unconfirmed: <https://orentara.com/en/insights/uae-pdpl-executive-regulations-status>,
  <https://business-ciso.com/blog/uae-pdpl-executive-regulations-status>. A lawyer should confirm.
- Checked the repo: mobile sign-up password hint already matches the 15-character policy; the sessions and change
  password screens exist. Setup note: the `add_repo` tool was not offered this run, but the repo was already cloned.

### Changed
- `lib/email-dns.ts`: `findDmarcRecords` now follows the RFC 7489 parent-domain fallback, so a sending subdomain
  with no own DMARC record is judged by the parent record (run 8 found-not-built). Stops at two labels. Doc line
  added to `docs/SECURITY.md`. No migration, setting or secret.
- Tests: 3 new in `email-dns.test.ts` (parent used; own record preferred and no query above two labels; still fails
  when no level has a record).
- Checks: lint, typecheck, shared, mobile and 203 API tests, secret scan and audit pass. No auth or email send code
  changed, so no live sign-up walk.

### Found, not built
- DMARC reports (rua) still have no reader. BIMI, certificate pinning and screen-capture masking are still open.

### Needs a human decision
- Same as run 8: choose the sending domain and publish SPF, DKIM and DMARC. BIMI is optional and paid.

## 2026-12-27 (run 10: webhook receiver hardening)

### Researched
- OWASP Webhook Security Cheat Sheet: verify the HMAC over the raw body in constant time, reject stale timestamps
  (about 5 minutes), de-duplicate event IDs, cap the body size, answer floods with 429, return 401 without detail,
  accept old and new secret during rotation. <https://cheatsheetseries.owasp.org/cheatsheets/Webhook_Security_Cheat_Sheet.html>
  (fetched through a stored copy; secondary blog posts in the search results were not relied on).
- Checked against the code. Already good: raw-body HMAC with `timingSafeEqual`, 5-minute timestamp window on Didit and
  email (Svix) webhooks, payment webhooks idempotent through `provider_events`, generic 401 body.
- Gap found: all three webhook routes had `rateLimit: false` and the general 1 MiB body limit, so a public caller could
  make the server hash up to 1 MiB per request without any throttle.
- Not covered this run: ASVS v5 mapping, UAE rules, provider changelogs and pricing (next runs).

### Changed
- `routes/webhooks.ts`: payments, Didit and email webhooks now have a per-IP limit (`WEBHOOK_RATE_LIMIT_MAX`, default
  600 a minute, generous because providers use few addresses and retry on 429) and a body cap
  (`WEBHOOK_BODY_LIMIT_BYTES`, default 262144, answered with 413). Both settings are in `.env.example` and
  `docs/ARCHITECTURE.md`. No migration, no new secret.
- Tests: `webhook-limits.test.ts` (oversized body gets 413; a flood of unsigned calls gets 429 and none is accepted).

### Found, not built
- Secret rotation overlap: webhook verification accepts one secret only, so rotating `DIDIT_WEBHOOK_SECRET` or
  `RESEND_WEBHOOK_SECRET` means a short window of rejected events (providers retry). A "previous secret" setting
  would remove that window.
- Didit webhooks have no event-ID replay cache (only the 5-minute timestamp window); the handler's effects are
  idempotent, so the risk is low.

### Needs a human decision
- Check the real provider payload sizes once Didit is live; raise `WEBHOOK_BODY_LIMIT_BYTES` if a decision payload
  exceeds 256 KiB. Same decision as before on the sending domain and email DNS.

## 2026-12-27 (run 11: webhook secret rotation overlap, Fastify guard)

### Researched
- Zero-downtime webhook secret rotation: providers sign with old and new secrets during an overlap and receivers
  should accept either until the old one is retired. <https://www.svix.com/blog/zero-downtime-secret-rotation-webhooks>
  (search titles only; the rule matches run 10's finding). The Svix verifier here already accepts several `v1` signatures.
- Fastify advisories: search titles list a denial of service from streams left open after an HTTP/2 stream reset,
  fixed in 5.12.10 (secondary source: <https://patchstack.com/database/npm/plugin/fastify/vulnerability/npm-fastify-vulnerable-to-denial-of-service-via-stream-payloads-leaked-after-an-http-2-stream-reset>).
  The lock file already resolves Fastify 5.12.10. Details not confirmed against the official advisory.
- Not covered this run: ASVS v5 mapping, UAE rules, provider changelogs and pricing (next runs).

### Changed
- Optional `RESEND_WEBHOOK_SECRET_PREVIOUS` and `DIDIT_WEBHOOK_SECRET_PREVIOUS`: while set, reports signed with the
  old secret are still accepted, so a rotation loses no bounce, complaint or ID check result. Both secrets are always
  checked, so timing does not reveal which matched. Startup fails if a previous value is set without the current one
  or equals it. Documented in `.env.example`, `docs/SECRETS_ROTATION.md` and `docs/ARCHITECTURE.md`. No migration.
- Runtime guard now requires Fastify 5.12.10 or later (was 5.12.9); test updated.
- Tests: email webhook rotation (old secret refused, accepted only while configured, refused again after removal),
  Didit previous secret (third secret always refused), config refusals for equal or orphaned previous secret.
- Checks: lint, typecheck, 76 shared, 31 mobile and 210 API tests, secret scan and audit pass. Only webhook
  verification changed, not sign-up, codes or sending, so no live sign-up walk.

### Found, not built
- Didit webhooks still have no event-ID replay cache (idempotent effects, low risk).
- `pnpm audit` reports phone-build-tooling-only advisories (domutils, image-size, tar); not in the API runtime.

### Needs a human decision
- None new. Earlier items stand: sending domain and email DNS, pinning and screen-capture protection, payload size check once Didit is live.

## 2026-12-27 (run 12: December 2026 Node.js security releases in the runtime guard)

### Researched
- Node.js December 2026 security releases (22.24.0, 24.24.0, 26.15.x): four high issues (HTTP/2 use-after-free
  CVE-2026-143941, TLS `socket.authorized` after renegotiation CVE-2026-143942, IPv6 SAN check CVE-2026-143943, PEM
  passphrase prompt blocking the event loop CVE-2026-143948) and many medium TLS, HTTP/2 and permission-model issues.
  <https://nodejs.org/en/blog/vulnerability/december-2026-security-releases> (page lists no per-advisory fixed
  versions, so the first release of each line is used as the minimum).
- ASVS v5 search returned only titles (<https://softwaremill.com/whats-new-in-asvs-5-0/>); not mapped yet.
- Not covered this run: ASVS v5 mapping, UAE rules, provider changelogs and pricing.

### Changed
- `lib/runtime-guard.ts`: the API now refuses to start on Node 22 before 22.24.0, Node 24 before 24.24.0, Node 26
  before 26.15.1, and on lines with no security support (20, 25 and others). Before, only Node 26 was checked.
  `engines.node` in `package.json` now matches. Tests updated with negative cases for each line.
- Checks: lint, typecheck, 76 shared, 31 mobile and 211 API tests, secret scan and audit pass. Auth and email code
  untouched, so no live sign-up walk. Local Node is 22.24.0.

### Found, not built
- Didit webhook event-ID replay cache (low risk, idempotent effects). ASVS v5 mapping still open.

### Needs a human decision
- Make sure the host runs Node 22.24.0, 24.24.0 or 26.15.1 or later, otherwise the API will refuse to start (by design).
  Earlier items stand.

## 2026-12-28 (run 13: UAE PDPL right of access, zod advisory check)

### Researched
- UAE PDPL (Federal Decree-Law 45 of 2021): a controller must report a breach to the UAE Data Office and tell affected
  people when privacy is at risk; the law says "immediately" and the time limit sits in Executive Regulations that one
  source could not confirm as published (72 hours seen elsewhere comes from other regimes).
  <https://solassecurity.com/insights/personal-data-breach-notification-under-the-uae-pdpl-what-to-file-and-when/>
  Other PDPL guides found (not read in full): <https://itsecnow.com/regulators/pdpl-executive-regulations-2026>,
  <https://orentara.com/en/insights/uae-pdpl-executive-regulations-status>. Data subject rights page not confirmed.
- zod advisory GHSA-mrhx-c7xc-m3w5 (high, heavy resource use on large arrays, fixed in 4.6.6):
  <https://github.com/expo/expo/issues/52470>. Lock file already resolves zod 4.6.7, so not affected.
- Not covered this run: ASVS v5 mapping (search returned only 4.0 pages), provider changelogs and pricing.

### Changed
- New `POST /v1/me/data-export` (service `exportAccountData`): the signed-in person gets a JSON copy of their own data
  (account, profile, social accounts, deals summary, own messages, terms accepted, tickets, notification settings,
  assistant chat). Needs the password again, limited to 3 an hour, audited as `user.data_exported`. Explicit column
  lists, so no password hash, MFA secret, tokens, other users' data or ID images. Payment, ledger and audit records
  are not included and the file says so. No migration, no new setting or secret.
- Tests: `data-export.test.ts` (no token 401, wrong or missing password 403, unknown field 400, own data only and no
  secrets, audit row, fourth call in an hour 429).
- Checks: lint, typecheck, shared, mobile and 214 API tests, secret scan and audit pass. Auth and email untouched, so
  no live sign-up walk.

### Found, not built
- Mobile "Download my data" button on the account screen (the API is ready). Didit event-ID replay cache. ASVS v5 mapping.

### Needs a human decision
- Whether the export should also hold payment and payout history (needs legal advice on what the person may receive),
  and who is named as PDPL contact for breach reports. Earlier items stand.

## 2026-12-28 (run 14: mobile "Download my data", account screen wording)

### Researched
- OWASP ASVS 5.0 chapter list (V6 Authentication, V7 Session Management, V9 Self-contained Tokens, V14 Data Protection,
  V16 Logging): <https://sentrixhub.com/owasp-asvs-5-0-table-of-contents/>. That page is an overview only and has no
  requirement text, so a per-requirement mapping still needs the official ASVS 5.0.0 CSV. Not done.
- React and Expo advisories: the search returned only the December 2025 React Server Components issues (React and Expo
  changelog, Canadian Cyber Centre AV25-804 and AV25-834) and the React Native CLI RCE CVE-2025-11953. The app uses
  neither server components nor the community CLI server in production, and nothing new for December 2026 was found.
  <https://expo.dev/changelog/mitigating-critical-security-vulnerability-in-react-server-components>,
  <https://www.csa.gov.sg/alerts-and-advisories/alerts/al-2025-104/>
- Not covered this run: UAE rules, provider changelogs and pricing.

### Changed
- New mobile screen `download-data` (Account, Security): the person types their password, the app calls
  `POST /v1/me/data-export` (run 13) and opens the share sheet with the JSON. The password field is cleared after
  success. The screen says what is left out (payments, payouts, audit records, ID photos, passwords), that the copy holds
  personal details, and that it is limited to 3 an hour. No change to the API, schema, settings or secrets.
- Helpers `canRequestExport` and `exportToShareText` with tests (empty or over-long password blocked, non-object server
  answer rejected).
- Account screen: two rows were both named "Notifications"; the settings one is now "Notification settings" so screen
  readers and people can tell them apart.
- Checks: lint, typecheck, 76 shared, 34 mobile and 214 API tests, secret scan and audit pass. The test databases had to be
  recreated with `pnpm db:setup-local` first (new container). Auth and email code untouched, so no live sign-up walk.

### Found, not built
- The export goes through the system share sheet as text. A file via expo-sharing would be tidier but adds a dependency
  and needs a decision. Screen has no on-device test beyond the helpers (no React Native test harness yet).
- Didit event-ID replay cache. ASVS v5 per-requirement mapping.

### Needs a human decision
- Same as run 13: whether the export should include payment and payout history, and who is the PDPL breach contact.

## 2026-12-28 (run 15: Didit webhook X-Signature-V2)

### Researched
- Didit webhook docs: `X-Signature-V2` (HMAC-SHA256 over sorted-key compact JSON, Unicode kept) is the recommended
  header because it survives proxies that re-encode the body; `X-Signature` signs the exact raw bytes;
  `X-Signature-Simple` is deprecated and signs only the envelope, not the decision body. Timestamp window 300 s.
  Retries (on 5xx, 404, timeouts) at about 1 and 5 minutes, then dropped; `event_id` is stable across retries.
  After a secret rotation Didit also sends `*-Previous` headers for 24 hours.
  <https://docs.didit.me/integration/webhooks>, <https://didit.me/blog/api-security-webhooks-hmac-key-rotation/>
- Not covered this run: UAE rules (TDRA, UAE PASS, Central Bank), Resend/Twilio/Expo pricing and changelogs, ASVS v5 mapping.

### Changed
- `DiditClient.verifyWebhook` now accepts a valid `X-Signature-V2` as well as `X-Signature`, against the current or
  the previous secret we hold. Same 5-minute timestamp check. `X-Signature-Simple` is deliberately not accepted.
  The webhook route passes the new header. No migration, setting or secret.
- Tests: V2 accepted after body re-encoding and with the previous secret; refused for changed content, stale
  timestamp, wrong secret, non-JSON body; route test with good and bad V2 signature (401).
- Checks: lint, typecheck, 216 API tests, secret scan and audit pass. Email and auth untouched, so no live walk.

### Found, not built
- Event-ID replay cache for Didit: the handler already ignores sessions that are completed, so the gain is small.
- Didit `*-Previous` headers are not read, since we hold our own previous-secret setting.

### Needs a human decision
- Same as before (payment history in the export, PDPL breach contact, sending domain DNS).

## 2026-12-29 (run 16: personal data requests, UAE SMS and PDPL review)

### Researched
- UAE PDPL (Federal Decree-Law 45 of 2021): still no Executive Regulations as of a 9 November 2026 summary. The law already
  expects access, correction, erasure, restriction and objection handling (Articles 13 to 17), a notice of purposes, processor
  contracts, and breach reports to the UAE Data Office. No fixed response deadline or breach timing until the Regulations
  issue; six months to comply after that. Vendor blog, medium confidence; article numbers need a lawyer's check against the
  official text. <https://orentara.com/en/insights/uae-pdpl-executive-regulations-status>
- UAE SMS: vendor pages say SMS to UAE numbers needs a sender ID registered with TDRA through Etisalat or du, with Arabic and
  English templates approved separately, and unregistered senders are blocked. Vendor marketing, not the regulator; nothing
  found on OTP-specific exemptions. <https://www.messagecentral.com/blog/sms-otp-uae>
- Not covered this run: UAE PASS and Central Bank rules, Resend/Twilio/Expo changelogs and pricing, ASVS v5 mapping.
  Searches returned titles only for most pages, so depth was limited.

### Changed
- New support category `privacy` ("My personal data") for correction, restriction, objection and other PDPL requests.
  These tickets open as `escalated`, so a person sees them first, like payments, payouts and disputes. Access (run 13) and
  erasure (delete account) already had their own screens. No migration (category is a text column), no setting, no secret.
- Mobile ticket form shows the new category; label helper test extended.
- Tests: `privacy-tickets.test.ts` (privacy ticket escalated; account ticket stays open; unknown category 400; no token 401).
- Checks: lint, typecheck, 76 shared, 34 mobile and 218 API tests, secret scan and audit pass. Test databases had to be
  recreated with `pnpm db:setup-local`. Auth and email untouched, so no live sign-up walk.

### Found, not built
- No target response time or staff queue filter for privacy tickets yet (needs the legal deadline). Admin console list was
  not changed. TDRA sender ID status for OTP SMS is a provider and owner task.

### Needs a human decision
- Confirm with the TDRA or the SMS provider that the OTP sender ID is registered before launch in the UAE.
- A lawyer should confirm PDPL response times for data requests, and who is the PDPL contact. Earlier items stand.

## 2026-12-29 (run 17: provider changelogs check, admin filter for personal data requests)

### Researched
- Resend webhook verification: requests carry `svix-id`, `svix-timestamp` and `svix-signature` (`v1,` base64). Our
  `/webhooks` email route already reads those headers; the page names no algorithm or time window.
  <https://resend.com/docs/webhooks/verify-webhooks-requests>
- Expo: searches returned only third-party pull requests about December 2026 build-tool advisories (tar, minimatch) on
  SDK 57/58, matching the "phone app build tooling only" line our audit already prints. No Expo-published advisory found.
  <https://github.com/megamono-dev/megamono/pull/11>
- Not covered: Twilio and Anthropic changelogs, UAE PASS, Central Bank payment rules, ASVS v5 mapping. Search results were
  mostly titles, so depth was limited.

### Changed
- Admin support list accepts `category` (any known ticket category). The console has a new tab "Personal data requests"
  (privacy category) so those tickets can be worked as one queue. Staff permission `support.manage` unchanged. No migration,
  setting or secret.
- Test: privacy filter returns only privacy tickets; unknown category is 400; a creator is refused (403).
- Checks: lint, typecheck, 219 API tests, secret scan and audit pass. Auth and email untouched, so no live sign-up walk.

### Found, not built
- Response-time target for privacy tickets (needs the legal deadline). Expo SDK upgrade to clear build-tool advisories
  is a separate decision.

### Needs a human decision
- Same as run 16 (SMS sender ID registration, PDPL response times and contact).

## 2026-12-29 (run 18: ASVS 5.0 session chapter, password before ending sessions, staff session revoke)

### Researched
- OWASP ASVS 5.0.0 chapter V7 (sessions): 7.5.2 users can view sessions and, after re-authenticating with at least one factor,
  end any or all of them; 7.4.5 administrators can end sessions of one user; 7.4.2 sessions end when an account is disabled or
  deleted; 7.5.1 full re-authentication before changing email, phone or MFA; 7.3.1/7.3.2/7.1.1 an inactivity timeout and absolute
  lifetime must exist and be documented. <https://github.com/OWASP/ASVS/blob/v5.0.0/5.0/en/0x16-V7-Session-Management.md>
- Twilio changelog, 11 Nov 2026: Verify geo-permission defaults moved to "monitor for fraud" for seven countries (Australia, Brazil,
  Colombia, Chile, Turkey, Thailand, Japan). The page does not mention the UAE. <https://www.twilio.com/en-us/changelog/Verify_Geo_Permission_Update0>
- Mapping of our code: 7.4.2 met (suspended and deleted users are refused by status, refresh tokens revoked); 7.5.2 and 7.4.5 were gaps.

### Changed
- Ending a device (`POST /v1/me/sessions/:id/revoke`) and all other devices (`/v1/me/sessions/revoke-others`) now need the current
  password. A wrong password counts like a failed sign-in, is committed on its own, and locks the account after 8 tries for 15 minutes.
  The old `DELETE /v1/me/sessions/:id` route is removed (clients must update; the mobile app does).
- New staff route `POST /v1/admin/users/:id/sessions/revoke` (permission `users.suspend`, MFA, reason required, audited as
  `user.sessions_revoked_by_staff`): ends every session of one customer without suspending the account. Not allowed on yourself.
- Mobile "Signed-in devices" screen asks for the password before signing devices out.
- Tests: wrong or missing password refused and devices stay signed in; lockout after repeated guesses; old DELETE route is 404;
  staff revoke works, is audited, and is refused without reason, without permission, and on the staff member's own account.
- No migration, setting or secret.

### Found, not built
- 7.5.1: changing the mobile number (`PUT /me/phone`) still needs no password. The number is only a verification channel here
  (it clears verification until a new code is confirmed), so risk is low; add a password check if the number ever becomes a sign-in or recovery factor.
- 7.3.1/7.3.2: refresh tokens have a fixed expiry but the inactivity and absolute lifetimes are not written down as a decision.
- No button for the new staff session revoke in the admin console yet.
- Twilio geo permissions for the UAE should be checked in the Twilio console by the owner (not possible from here).

### Needs a human decision
- Decide and document the session inactivity timeout and absolute lifetime (ASVS 7.1.1). Earlier items stand.

## 2026-12-30 (run 19: Node.js December advisory check, absolute session lifetime)

### Researched
- Node.js December 2026 security release: critical CVE-2026-143945 (JSON.parse memory corruption, DoS and a reproduced RCE) affects
  Node 26 up to 26.15.0 and 27 alpha only; Node 22 and 24 are not affected. Our `engines` already allows only
  `^22.24.0 || ^24.24.0 || >=26.15.1`, and the sandbox runs 22.24.0. Deployment hosts must still run a patched version.
  <https://nodejs.org/en/blog/vulnerability/december-2026-json-parse-vulnerability>
- Fastify: search returned advisories CVE-2026-25223 and CVE-2026-25224 (titles only, details not read); `pnpm security:audit` passes.
  <https://nvd.nist.gov/vuln/detail/cve-2026-25224>
- Not covered: UAE PASS, Central Bank rules, Anthropic and Expo changelogs.

### Changed
- Absolute session lifetime (ASVS 7.3.2): new setting `SESSION_MAX_DAYS` (default 90, 1 to 365). A refresh after that time since sign-in
  is refused, the whole session family is revoked (committed), and the person signs in again. Idle timeout stays `REFRESH_TOKEN_TTL_DAYS`.
  Both numbers are written down in `docs/ARCHITECTURE.md` (ASVS 7.1.1). No migration, no secret. `.env.example` updated.
- Tests (`session-lifetime.test.ts`): a session inside the limit refreshes; one past it is refused with 401, all tokens revoked, and a fresh sign-in works.
- Checks: lint, typecheck, 224 API tests, secret scan and audit pass (test databases recreated with `pnpm db:setup-local`).
  Sign-up, email code, phone code, reset and sign-in are covered by the existing integration tests; no separate live walk this run.

### Found, not built
- Admin console button for the staff session revoke (run 18). 7.5.1 phone change without password (low risk, see run 18).

### Needs a human decision
- Confirm 30 days idle and 90 days absolute are right for the app. Make sure hosting runs Node 22.24+, 24.24+ or 26.15.1+. Earlier items stand.

## 2026-12-30 (run 20: mobile storage review, admin button for staff session revoke)

### Researched
- OWASP MASVS v2.1 (storage, auth) and the OWASP Mobile Application Security Cheat Sheet, used as a checklist against the Expo app.
  <https://cheatsheetseries.owasp.org/cheatsheets/Mobile_Application_Security_Cheat_Sheet.html>
- Expo/React Native advisories for December 2026: search returned only third-party upgrade pull requests and blog posts, no Expo
  advisory that names SDK 54 (the app uses Expo ~54.0.38, React Native 0.81.6). `pnpm security:audit` reports only build-tool packages
  (domutils, image-size, node-forge, tar) and nothing that reaches the server or console. Nothing confirmed, so no change.
- Code check: the refresh token is kept in expo-secure-store (not plain storage). Android backup was not switched off in `app.json`.

### Changed
- `apps/mobile/app.json`: `android.allowBackup` set to `false`, so app data is not copied to cloud or device backups (MASVS-STORAGE).
- Admin console, user page: new "Sign out everywhere" button (permission `users.suspend`, reason required) that calls the existing
  `POST /v1/admin/users/:id/sessions/revoke` from run 18. Closes the gap noted in runs 18 and 19. Server tests for that route
  (reason required, permission needed, not on yourself, audited) already exist; no API change, no migration, no setting.
- Checks: lint, typecheck, 224 API tests, secret scan, audit pass. No auth code changed, so no new live walk.

### Found, not built
- Phone change without password (run 18, low risk). No jailbreak/root detection or screenshot blocking on the mobile app; not
  proportionate yet, decide before handling ID document images on device.
- UAE PASS, Central Bank rules, Anthropic and Expo changelogs still not covered.

### Needs a human decision
- Earlier items stand (SMS sender ID, PDPL contact, session timeouts, Node hosting version, Twilio UAE geo permissions).

## 2026-12-30 (run 21: UAE PASS relying-party review, provider call timeouts)

### Researched
- UAE PASS relying-party practice (third-party integration guides, not the official documentation, so treat as secondary): random single-use
  state bound to the starting session, exact registered redirect URI, server-side code exchange only, never join accounts by email or phone
  (use the UAE PASS uuid), keep `returnTo` server-side, do not log codes or tokens, do not store the full userinfo response.
  <https://www.sultanbyte.com/uae-pass-production-authentication-guide>
  Our adapter already follows these (state, device-held verifier plus one-time ticket, uuid linking, Emirates ID number not read).
  Not confirmed from official sources: PKCE and ID-token/nonce support at UAE PASS; confirm during the staging assessment.
- CBUAE payment rules: search returned only law-firm and consultancy summaries (e.g. <https://www.legal500.com/intelligence/united-arab-emirates/finance-and-banking/uae-payment-service-provider-regulation-cbuae-rpscs-licensing-capital-and-compliance>).
  Nothing read in detail; no change. Licensing questions stay with the owner's lawyer.
- Not covered: Anthropic and Expo changelogs.

### Changed
- `providers/uaepass.ts`: the token and userinfo calls now carry a 10 second timeout (`AbortSignal.timeout`), like every other provider.
  Before, a silent UAE PASS could hold a sign-in request open. No migration, no setting.
- Test (`legal.test.ts`): both calls carry an abort signal; a provider that never answers makes the exchange fail.
- Checks: lint, typecheck, 225 API tests, secret scan and audit pass. No auth flow logic changed, so no live walk.

### Found, not built
- PKCE and nonce for UAE PASS (only if the staging assessment says it is supported). Phone change without password (run 18).

### Needs a human decision
- Earlier items stand (SMS sender ID, PDPL contact, session timeouts, Node hosting version, Twilio UAE geo permissions, UAE PASS onboarding).

## 2026-12-31 (run 22: Anthropic model status, Expo SDK age, licence reader output validation)

### Researched
- Anthropic model deprecations page: `claude-opus-5-5` (retirement not before 22 Sep 2027) and `claude-sonnet-5-5` (not before 28 Sep 2027),
  the two models the app calls, are both Active. Nothing to change. <https://platform.claude.com/docs/en/about-claude/model-deprecations>
- Expo SDK 56 changelog (released 21 May 2026, React Native 0.85, Hermes v1 default, `fetch` changes). It lists no CVEs. The app is on SDK 54,
  two or more releases behind; support dates for SDK 54 are not stated on that page. <https://expo.dev/changelog/sdk-56.md>
- OWASP API Security Top 10 API10 (unsafe consumption of APIs) used as a checklist against the three Claude-backed providers.
- Note: the `add_repo` tool was not available in this run's tool list; the existing clone and the `claude/daily-hardening` branch were used.

### Changed
- `providers/licence-reader.ts`: the licence reader answer is now treated as untrusted. Strings are length-capped (name 200, number 64,
  authority 200) and refuse control characters, `expiresOn` must be a real calendar date (not 2030-02-31), unknown keys are rejected, and an
  answer whose `stop_reason` is not a normal finish (cut off or refused) is never read. No migration, no setting.
- Test (`licence-reader.test.ts`): normal answer passes; max_tokens and refusal stops, oversized name, control character, fake date and an
  extra `approved` key are each refused.
- Checks: lint, typecheck, 226 API tests, secret scan, audit pass (test databases recreated with `pnpm db:setup-local`). No auth code
  changed, so no live walk.

### Found, not built
- Plan the Expo SDK 54 to 56/57 upgrade (a larger change: Hermes v1, `expo/fetch`, Xcode 26.4 minimum). Not a small safe step.
- Brief reader and content review already use zod-checked structured output; not changed. Phone change without password (run 18) and
  UAE PASS PKCE/nonce still open.

### Needs a human decision
- Whether and when to upgrade the mobile app from Expo SDK 54. Earlier items stand (SMS sender ID, PDPL contact, session timeouts,
  Node hosting version, Twilio UAE geo permissions, UAE PASS onboarding).

## 2026-12-31 (run 23: ASVS 7.5.1 re-authentication for phone change)

### Researched
- OWASP ASVS 5.0 requirement 7.5.1 (level 2): full re-authentication before changing sensitive account attributes that can affect
  authentication, named as email address, phone number, MFA configuration and account recovery information. Read through a third-party
  summary, not the ASVS text itself. <https://safeguard.sh/resources/blog/asvs-5-v7-5-1-reauthenticate-before-account-changes>
- Only this one angle was researched this run (a search on re-authentication before changing a phone number or recovery factor).
  Provider changelogs, UAE rules and stack advisories were not re-checked today; run 22 covered the model and Expo status.
- Note: the `add_repo` tool was again not in the tool list; the existing clone and `claude/daily-hardening` were used.

### Changed
- `PUT /v1/me/phone` now needs `currentPassword` when the number being replaced is already verified (a different number from the
  verified one). Missing password gives 400 `PASSWORD_REQUIRED`; a wrong one gives 400 `CURRENT_PASSWORD_INVALID` and counts toward the
  8-try lockout, committed on its own. Fixing a number that was never verified (sign-up typo) still needs no password.
- The password re-check moved from `routes/sessions.ts` to `lib/reauth.ts` so both routes share one implementation (no behaviour change there).
- Mobile "Verify your mobile number" screen shows a password field when the current number is verified, and shows save errors in a banner.
- Test (`signup-verification.test.ts`): replacing a verified number without a password and with a wrong password is refused and the
  verification stays; an unverified number can still be fixed without one. The existing change test now sends the password.
- No migration, setting or secret.
- Checks: lint, typecheck, 227 API tests, secret scan, audit pass (test databases recreated with `pnpm db:setup-local`). Sign-up, email
  and phone codes, reset and sign-in are covered by the integration tests; no separate live walk against a started server this run.

### Found, not built
- Other ASVS 7.5.1 items not checked: email change, MFA setup/removal and recovery changes were not reviewed this run.
- Reset-by-phone does not exist (reset codes go by email), so the phone is a verification channel only; the password rule is added anyway as defence in depth.

### Needs a human decision
- None new. Earlier items stand (SMS sender ID, PDPL contact, session timeouts, Node hosting version, Twilio UAE geo permissions,
  UAE PASS onboarding, Expo SDK upgrade).

## 2026-12-31 (run 24: ASVS 7.5.1 and NIST authenticator events for staff MFA enrolment)

### Researched
- NIST SP 800-63B-4, authenticator events: adding an authenticator needs authentication at the level it will be used at, and the person must
  be notified through a channel independent of the binding transaction; invalidating one should also be notified. <https://pages.nist.gov/800-63-4/sp800-63b/events>
- Review of this codebase against that: there is no email-change route (email cannot change), so the open ASVS 7.5.1 items from run 23 reduce
  to staff MFA enrolment. Only this angle was researched; provider changelogs, UAE rules and stack advisories were not re-checked today.
- Note: the `add_repo` tool was again not in the tool list; the existing clone and `claude/daily-hardening` were used.

### Changed
- `POST /v1/auth/mfa/setup` now needs `currentPassword` (wrong: 400 `CURRENT_PASSWORD_INVALID`, counted toward the 8-try lockout; missing: 400).
  A failed check leaves no pending secret.
- Turning MFA on (`/v1/auth/mfa/enable`) now emails the account owner a notice (`mfa_enabled` template, no code or secret in it). Best effort.
- Test `test/mfa-enrolment.test.ts`: missing and wrong password refused with no secret stored, wrong code refused with no mail, success sends one notice.
- No migration, setting or secret. No client calls these two routes yet (staff enrol through the API), so no UI change.
- Checks: lint, typecheck, 228 API tests, secret scan, audit pass. Only staff MFA routes changed, so no live sign-up walk (covered by integration tests).

### Found, not built
- No route exists to remove or reset staff MFA; recovery is by an operator with database access (`scripts/create-admin`). Needs a design
  (two-person approval) before building.
- Phone change notice by email to the account owner is not sent (the old number is not notified). Small follow-up.

### Needs a human decision
- How a staff member who lost their authenticator is recovered. Earlier items stand (SMS sender ID, PDPL contact, session timeouts, Node
  hosting version, Twilio UAE geo permissions, UAE PASS onboarding, Expo SDK upgrade).

## 2027-01-01 (run 25: OWASP Mobile Top 10 pass, Fastify advisory recheck, phone change notice)

### Researched
- OWASP Mobile Top 10 (2024) result pages and a React Native fintech checklist, only as a scan; no new gap found beyond items already logged
  (storage in run 20, session handling in runs 18 and 19). <https://owasp.org/www-project-mobile-top-10/>
- Fastify advisories re-checked against our locked 5.12.10: schema validation bypass for root-level primitive bodies (fixed 5.12.1)
  <https://securitycontext.com/cve/CVE-2026-18504> and memory amplification from tiny body chunks (fixed 5.12.9)
  <https://intel.fencer.dev/CVE-2026-135218>. Both are fixed in our version; we already set a request timeout (run 6).
- `pnpm security:audit`: no high or critical advisory reaches the server, console or shared package.
- Not re-checked today: provider changelogs, UAE rules, email deliverability.
- Note: the `add_repo` tool was again not in the tool list; the existing clone and `claude/daily-hardening` were used.

### Changed
- When a verified mobile number is replaced (`PUT /v1/me/phone`, password already required), the account email gets a `phone_changed` notice
  with the new number masked to its last 3 digits, no code. Best effort. Fixing a never-verified number sends nothing.
- Test (`signup-verification.test.ts`): wrong password sends no notice; verified replacement sends exactly one, masked; unverified fix sends none.
- No migration, setting or secret. Checks: lint, typecheck, API tests, secret scan, audit pass. No live sign-up walk (only a notice added
  to an existing route; covered by integration tests).

### Found, not built
- Old number is not notified by SMS (would cost per message; email only).

### Needs a human decision
- None new. Earlier items stand (staff MFA recovery design, SMS sender ID, PDPL contact, session timeouts, Node hosting version, Twilio UAE
  geo permissions, UAE PASS onboarding, Expo SDK upgrade).

## 2027-01-01 (run 26: UAE PASS documentation check, notice when devices are signed out)

### Researched
- Official UAE PASS web-application guide, authorize step: parameters are `response_type`, `redirect_uri`, `client_id`, `state` (recommended against CSRF),
  `scope`, `acr_values`, `ui_locales`. PKCE, `code_challenge` and `nonce` are not mentioned. <https://docs.uaepass.ae/feature-guides/authentication/web-application/1.-obtaining-the-oauth2-access-code>
- Same guide, token step: `grant_type`, `redirect_uri`, `code` are shown as query parameters, with a Basic authorization header and
  `Content-Type: multipart/form-data`; no `code_verifier`. <https://docs.uaepass.ae/guides/authentication/web-application/2.-obtaining-the-access-token>
  Conclusion: PKCE is not documented, so it is not added (an unknown parameter could break the flow). Our state plus device-held verifier stays.
- Only this angle was researched; provider changelogs, UAE regulation and stack advisories were not re-checked today.
- Note: the `add_repo` tool was again not in the tool list; the existing clone and `claude/daily-hardening` were used.

### Changed
- Signing out one device, or every other device, now emails the account owner a `sessions_ended` notice (no code or link). Best effort, and
  nothing is sent when the password is wrong or when no other device was signed out.
- Test (`sessions.test.ts`): wrong password sends nothing; one sign-out sends one notice; "sign out others" with nothing to end sends none.
- No migration, setting or secret. No live sign-up walk (only a notice added to existing routes; covered by integration tests).

### Found, not built
- Our UAE PASS token call sends a form-encoded body; the official guide shows query parameters with a multipart body. Unknown which the live
  service accepts. Not changed without staging access; check it during the staging assessment.
- `ui_locales` (en/ar) is not sent to UAE PASS; small follow-up once Arabic is supported.

### Needs a human decision
- None new. Earlier items stand (staff MFA recovery design, SMS sender ID, PDPL contact, session timeouts, Node hosting version, Twilio UAE
  geo permissions, UAE PASS onboarding, Expo SDK upgrade).

## 2027-01-01 (run 27: Next.js and jose advisory check, notices for data download and account deletion)

### Researched
- Next.js middleware/proxy authorization bypasses (CVE-2026-44575 fixed in 15.5.16, CVE-2026-45109 for middleware.ts with Turbopack fixed in
  15.5.18); reported as exploited by aggregators on 21 Dec 2026, not in CISA KEV as of 22 Dec. Our console is on 15.5.31, so it is past both
  fixes. The API enforces `requireStaff` itself, so the console middleware is not the only gate. <https://forethreat.com/news/nextjs-middleware-bypass-cve-2026-44575-dec-2026/>
- `jose` CVE-2026-34240 is in the Swift/Dart library of that name (fixed 0.3.5+1), not the npm package; we lock npm jose 6.3.1 (latest). Not applicable.
  <https://security-tracker.debian.org/tracker/CVE-2026-34240>
- Only this angle was researched; provider changelogs, UAE rules and email deliverability were not re-checked today.
- Note: the `add_repo` tool was again not in the tool list; the existing clone and `claude/daily-hardening` were used.

### Changed
- Downloading a copy of personal data (`POST /v1/me/data-export`) now emails the owner a `data_export` notice (no data, code or link).
- Deleting an account now emails a `account_deleted` confirmation to the address the account had, taken before it is erased.
- Both are best effort and are not sent when the password or confirmation is refused.
- Tests: `data-export.test.ts` (refused request sends none; success sends one without the address in the body) and
  `account-deletion.test.ts` (refused sends none; success sends one).
- No migration, setting or secret. Checks: lint, typecheck, 232 API tests, secret scan, audit pass. No live sign-up walk (notices on existing routes).

### Found, not built
- `outbound_messages` keeps the recipient address and body after an account is deleted. Retention or erasure of that log needs a decision
  on how long mail records must be kept.
- Phone-build tooling advisories (domutils, image-size, node-forge, tar, ws) remain build-time only.

### Needs a human decision
- Retention period for the outgoing mail log after account deletion (PDPL). Earlier items stand (staff MFA recovery design, SMS sender ID,
  PDPL contact, session timeouts, Node hosting version, Twilio UAE geo permissions, UAE PASS onboarding, Expo SDK upgrade).

## 2027-01-02 (run 28: retention setting for the outgoing message log)

### Researched
- UAE PDPL (Federal Decree-Law 45 of 2021) storage limitation: a search returned only titles and the official text link, so no retention period was
  read or assumed. <https://uaelegislation.gov.ae/en/legislations/1972/download>. The period stays a setting to agree with a lawyer.
- Only this angle was researched; provider changelogs, stack advisories and email deliverability were not re-checked today.
- Note: the `add_repo` tool was again not in the tool list; the existing clone and `claude/daily-hardening` were used. The fresh container had no
  local `cm` database role; it was created locally for the tests (nothing in the repo).

### Changed
- New setting `compliance.outboundMessageRetentionDays` (admin console, Settings, compliance; 0 to 3650, default 0 = keep everything, so no behaviour
  change until someone decides). When above 0, the background job deletes outgoing message log rows older than that, up to 1000 per minute,
  and writes one `outbound_messages.purged` audit entry with the count only (no addresses). Closes the run 27 "found, not built" item.
- Test `message-log-retention.test.ts`: 0 keeps old rows; 90 days deletes only older rows and audits the count without addresses; a negative value is refused.
- No migration, secret or env variable. `docs/DATABASE.md` updated.

### Found, not built
- Nothing new.

### Needs a human decision
- How long to keep the outgoing message log (PDPL, agree with a lawyer), then set it in the admin console. Earlier items stand (staff MFA recovery
  design, SMS sender ID, PDPL contact, session timeouts, Node hosting version, Twilio UAE geo permissions, UAE PASS onboarding, Expo SDK upgrade).

## 2027-01-02 (run 29: OWASP API8 misconfiguration pass, request ids)

### Researched
- OWASP API Security Top 10 2023, API8 security misconfiguration (headers, CORS, error handling, logging). Search returned general guides only; the existing
  helmet, CORS and error handler were reviewed against them. <https://owasp.org/projects/api-security-project>
- Fastify advisories recheck (DoS via HTTP/2 stream reset, fixed 5.12.10; earlier 5.12.9 fixes). Lockfile is on 5.12.10 and the runtime guard already
  enforces it. <https://patchstack.com/database/npm/plugin/fastify/vulnerability/npm-fastify-vulnerable-to-denial-of-service-via-stream-payloads-leaked-after-an-http-2-stream-reset>
- Only this angle was researched today. Provider changelogs, UAE rules and email deliverability were not re-checked.
- Note: the `add_repo` tool was again not in the tool list; the existing clone and `claude/daily-hardening` were used. Local `cm` role and databases were created locally.

### Changed
- Every API response now carries a server-made random `x-request-id`; a client-sent id is ignored (no log forging). Logs use the same id.
- Internal (500) errors include `requestId`; the phone app shows "Reference: XXXXXXXX" so support can find the request. No cause is leaked.
- The API sends a `Permissions-Policy` header that switches off all browser features.
- Tests: `security.test.ts` (unique uuid ids, forged id ignored, id on 404, 500 body has reference and no internal detail) and mobile `errors.test.ts`
  (reference only on internal errors, malformed reference ignored). `docs/SECURITY.md` updated. No migration, setting or secret.
- Checks: lint, typecheck, 238 API, 76 shared, 36 mobile tests, secret scan and audit pass. No live sign-up walk (no auth logic changed, headers only).

### Found, not built
- The admin console does not yet show the reference on its own error messages; small follow-up.

### Needs a human decision
- None new. Earlier items stand (staff MFA recovery design, SMS sender ID, PDPL contact, message log retention period, session timeouts, Node hosting
  version, Twilio UAE geo permissions, UAE PASS onboarding, Expo SDK upgrade).

## 2027-01-02 (run 30: admin console support reference, Next.js advisory recheck)

### Researched
- Next.js December 2026 security release and the older middleware bypass (CVE-2025-29927, listed by CISA as exploited). Search returned summaries only.
  The lockfile and `apps/admin` are on 15.5.31, the patched 15.x line named in the December release notes. No action needed.
  <https://www.shaz3e.com/blog/nextjs-security-release-december-2026/> <https://brandefense.io/security-news/nextjs-december-2026-security-advisories/>
  <https://github.com/vercel/next.js/security/advisories>
- Only this angle was researched today. Provider changelogs, UAE rules and email deliverability were not re-checked.
- Note: the `add_repo` tool was again not in the tool list; the existing clone and `claude/daily-hardening` were used. Local `cm` role and databases were created locally.

### Changed
- Closes the run 29 "found, not built" item: the admin console now shows "Reference: XXXXXXXX" on internal (500) errors, like the phone app.
  The check lives in one shared function `supportReference` (`packages/shared/src/error-reference.ts`): only code `INTERNAL` with a well-formed id gives a reference;
  anything else gives an empty string, so no markup or long text is ever shown.
- Test `error-reference.test.ts` (valid id, other error code, malformed and missing ids). No migration, setting or secret.
- Checks: lint, typecheck, 238 API, 79 shared tests, secret scan and audit pass. No live sign-up walk (no auth logic changed).

### Found, not built
- Nothing new.

### Needs a human decision
- None new. Earlier items stand (staff MFA recovery design, SMS sender ID, PDPL contact, message log retention period, session timeouts, Node hosting
  version, Twilio UAE geo permissions, UAE PASS onboarding, Expo SDK upgrade).
