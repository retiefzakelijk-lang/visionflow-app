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
