# Security

What the product does to protect accounts, money and private documents, what a security
review found and fixed, and what still has to be set up around the code before real customers
use it.

No software can be promised leak-proof. What can be done is to close known weaknesses, limit
how much any one failure exposes, keep an audit trail, and have the system tested by an
independent party before launch. This document is honest about which of those are done.

## Protections in the code

| Area | What is in place |
| --- | --- |
| Passwords | Stored only as salted scrypt hashes. The same response and timing for unknown emails, wrong passwords and locked accounts. |
| Sign-in attempts | Per-address rate limits on every sign-in and code route. Eight failures (password or authenticator code) pause the account for 15 minutes. |
| One-time codes | Five tries per code, a 60-second wait between codes and at most five codes per account per day. |
| Sessions | 15-minute access tokens that stop working the moment the user signs out or resets their password. Refresh tokens are random, stored hashed, replaced on every use, and reuse of an old one signs the whole device family out. On phones the refresh token is in the Keychain / Keystore; the web build keeps nothing in browser storage. |
| Devices | Account > Security lists signed-in devices and can sign any or all others out. Changing the password needs the current one, signs every other device out and is audited; wrong guesses count towards the sign-in lockout. |
| Request ids | Every response carries a server-made random `x-request-id` (a client-sent one is ignored, so logs cannot be forged). An internal error shows the person a short Reference taken from it, so support can find the exact request. The API also sends a Permissions-Policy that switches off every browser feature. |
| Staff | Authenticator code required (cannot be turned off in production), each code works once, access lapses after 8 hours, every permission is explicit and every action is written to the audit log. Staff tokens without a current authenticator sign-in are treated as strangers on customer routes. |
| Other people's data | Every route that takes an id checks the caller owns the record or is a party to the deal; anything else returns "not found". Covered by tests for deals, chats, files, wallet, assistant and reports. |
| Stored secrets | Authenticator keys are encrypted in the database with a key the database does not hold. One-time codes are stored as keyed hashes. |
| Uploads | A daily allowance per account (3 GB) on top of per-minute limits. Signing out removes the phone's push-notification token. |
| Private files | Trade licences, ID documents, submissions and evidence are served only through signed links that expire in 15 minutes. Identity and permit documents open only through their own audited staff routes. File type is checked from the file's contents, not its name. |
| Money | Amounts are calculated on the server only. A payment counts only after a signed, de-duplicated provider webhook. The sandbox provider cannot run in production. |
| Input | All input is validated against a schema. All SQL uses parameters. Links must be `https`. |
| Secrets | None in the repository, the mobile app or the web client. In production the server refuses to start with placeholder, short, reused or missing secrets, a development database password, plain-http addresses, sandbox payments or staff sign-in without an authenticator. A public address without `NODE_ENV=production` is refused too. |
| Client address | `X-Forwarded-For` is ignored unless `TRUST_PROXY` says how many proxies sit in front, so rate limits and audit addresses cannot be faked. |
| Logs | Sign-in tokens and query strings (which can carry file links and one-time codes) are never logged. Message bodies are redacted in production. |
| Staff console | Session cookies are `httpOnly`, `Secure`, `SameSite=Strict`. A content security policy limits scripts, images and requests to the console's own address; HSTS forces https. |
| UAE PASS | Each flow is bound to the device that started it: finishing needs a secret that never passes through the browser. A redirect alone changes nothing on any account. |
| Response headers | A strict content security policy (`default-src 'none'`, no framing), `nosniff`, no referrer, and `Cache-Control: no-store` unless a route sets its own caching, so private data is not kept in shared caches. |
| Automatic checks | `pnpm security:scan` (secrets in tracked files) and `pnpm security:audit` (dependency advisories reaching the server) run in CI. See `docs/SECRETS_ROTATION.md` for the secret inventory, rotation and what to do after a leak. |
| AI features | Off by default. The model has no tools, sees only the asking user's own records and never decides money, refunds or disputes. |

## Review of December 2026

An internal code review covered every route for access to other users' data, sign-in and
sessions, secrets, webhooks, uploads, SQL, the staff console and the mobile app. It found no
way for one customer to read another's data. It did find the weaknesses below, all fixed and
covered by `apps/api/test/security.test.ts`, `auth.test.ts` and `legal.test.ts`.

| Finding | Fix |
| --- | --- |
| Rate limits could be dodged by sending a fake `X-Forwarded-For` header | Header ignored unless `TRUST_PROXY` is set |
| Password-reset codes could be guessed over time by requesting new codes | Daily cap on codes per account |
| Wrong authenticator codes were not counted | They count towards the lockout; a used code is refused |
| Production would start with the placeholder secrets from `.env.example` | Start-up checks listed above |
| A UAE PASS link or sign-in could be finished by someone other than the person who started it (feature is off) | Flow bound to the starting device; account written only on completion |
| Staff tokens without an authenticator sign-in could read deals and chats | Treated as non-parties |
| The evidence-link route could open identity documents with the wrong permission | Limited to evidence and content files |
| A locked account answered differently from an unknown one | Same answer |
| Private file links lasted an hour and appeared in request logs | 15 minutes; query strings not logged |
| Staff console had no content security policy or HSTS | Added |
| Any user could flag any message | Only members of the conversation |
| Links accepted any scheme (`javascript:`, app schemes) | `https` only |
| Unlisted businesses could be opened by id | Active, own or deal counterpart only |
| Access tokens stayed valid for up to 15 minutes after sign-out or password reset | Ended at once |
| Authenticator keys and code hashes readable by anyone with a copy of the database | Keys encrypted; codes hashed with a server key |
| No daily upload limit; push token kept after sign-out | Daily allowance; token removed on sign-out |

## Known and accepted for now

These are smaller and are listed so they are decided on purpose, not forgotten.

- Registering with an email that already has an account says so. Hiding this needs a working
  email provider (the owner would be emailed instead); change it when email goes live.
- `pnpm audit` reports advisories in Expo and Next build tooling (`tar`, `postcss`,
  `image-size`). None are in the API that runs in production; clear them with the next Expo
  and Next upgrades.

## Before real customers: outside the code

The code cannot provide these. Each is required before launch.

1. **Hosting.** A UAE or other suitable region; the API and database on a private network;
   only the load balancer public; https everywhere (TLS 1.2+); `TRUST_PROXY` set to the real
   number of proxies; a web application firewall and DDoS protection in front.
2. **Secrets.** In the host's secret manager, as described in `SECRETS_AND_ACCESS.md`.
3. **Database.** Encryption at rest, TLS connections, a strong unique password, daily backups
   that are encrypted and have been restored at least once as a test, access limited to the
   server and named people.
4. **File storage.** Private object storage with encryption at rest, replacing the local-disk
   driver, plus malware scanning of uploads (the `scan_status` column is ready for it).
5. **Email, payments, UAE PASS.** Real provider adapters do not exist yet. Each must be
   reviewed when added; they handle the most sensitive data in the product.
6. **Independent penetration test.** By a qualified outside firm, on the deployed system,
   before launch and after major changes. An internal review does not replace this.
7. **Monitoring.** Alerts on repeated failed sign-ins, lockouts, webhook signature failures
   and unusual admin activity; logs kept somewhere staff cannot edit.
8. **People.** Two-factor sign-in on every company account (hosting, domain, app stores,
   email, code hosting); one login per person; access removed the day someone leaves.
9. **Data protection law.** A privacy policy, retention periods for ID documents and a breach
   response plan that meet the UAE Personal Data Protection Law. Confirm these with a lawyer;
   see `UAE_LEGAL_REQUIREMENTS.md`.

## Reporting a problem

Publish a security contact address before launch and say that reports will be answered within
a set number of working days.

## Email domain check

Gmail, Yahoo and Outlook need SPF, DKIM and a DMARC record for the sending domain. Before launch, and after any
DNS change, run `pnpm --filter @cm/api email:check-dns <domain> [dkim-selector]` (default selector `resend`). It
only reads public DNS records, sends nothing, and exits 1 when a record is missing or unsafe (for example SPF `+all`,
two SPF records, more than 10 SPF lookups, no DMARC, an empty DKIM key). `p=none` is accepted but warned about. A subdomain without its own DMARC record is checked against the parent domain, as receivers do.
