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
