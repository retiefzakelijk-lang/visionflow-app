# Logins, keys and secrets

Everything needed to run Creator Marketplace, where each item comes from and where it goes.

**No real secret is written in this file or anywhere in the repository, and none should ever
be.** Real values live in two places only: the hosting provider's secret store (for the
server) and the company password manager (for people). Do not send them by email or chat.

## 1. Demo logins (sample data only)

These work in the clickable demo and in a local database after `pnpm --filter @cm/api db:reset`.
They are public on purpose and unlock nothing real. The seed refuses to run in production.

| Who | Email | Password |
| --- | --- | --- |
| Business (Palm & Bean) | `palmandbean@demo.creator-marketplace.local` | `demo-password-2026` |
| Creators | `layla@`, `omar@`, `nadia@`, `sara@demo.creator-marketplace.local` | `demo-password-2026` |
| Local admin | `admin@demo.creator-marketplace.local` | random, printed by the seed with its authenticator key |

## 2. Staff logins (real deployment)

There are no default admin credentials. The first admin is created once, from a trusted
machine that can reach the production database:

```
pnpm --filter @cm/api admin:create -- --email you@company.com --name "Your Name"
```

It prints a random password and an authenticator key **once**. Save the password in the
password manager and add the key to an authenticator app (Google Authenticator, 1Password,
Authy). Staff sign-in always needs the six-digit code; the server refuses to start in
production with that turned off. Use `--role support` for support staff, who get no financial
or settings permissions until an admin grants them.

One account per person. Never share a staff login. Remove an account the day someone leaves.

## 3. Server secrets you generate yourself

Generate each with `openssl rand -hex 32`. Use different values for each one and for staging
and production. In production the server refuses to start if any of them is missing, shorter
than 32 characters, still a placeholder or the same as another.

| Variable | What it protects |
| --- | --- |
| `JWT_SECRET` | Signs sign-in tokens. Anyone holding it can act as any user. |
| `STORAGE_SIGNING_SECRET` | Signs private file links (trade licences, ID documents, submissions). |
| `ANALYTICS_HASH_SECRET` | Hashes identifiers in analytics so they cannot be reversed. |
| `DATA_ENCRYPTION_KEY` | Encrypts staff authenticator keys in the database. If it is lost or changed, staff must be given new authenticator keys, so back it up in the password manager. |
| `DATABASE_URL` | Database user and password. Use a strong password and require TLS (`?sslmode=require`). |

Changing `JWT_SECRET` signs everyone out, which is also the emergency switch if it ever leaks.

## 3a. What costs nothing

Everything in sections 2 and 3 is free: the secrets are random text you generate yourself, and
the first admin account is created with a command. Also free: a password manager (Bitwarden's
free plan), two-factor sign-in on GitHub and every other company account, Cloudflare's free plan
in front of the site, an Expo account, and applying to UAE PASS and to payment providers
(providers charge per transaction once live, not to apply). The costs that cannot be avoided
before a public launch are hosting, a domain, the Apple and Google developer accounts, and an
independent security test.

## 4. Keys issued by other companies

| Variable | Issued by | Needed for | Status |
| --- | --- | --- | --- |
| Payment provider API key and webhook secret | The payment provider chosen in `PAYMENT_PROVIDERS_UAE.md` | Real payments and bank payouts | Not available until a provider approves the business and an adapter is added. Until then `PAYMENT_PROVIDER=none` in production. |
| `UAEPASS_CLIENT_ID`, `UAEPASS_CLIENT_SECRET` | UAE PASS, after onboarding | "Sign in with UAE PASS" | Off (`UAEPASS_MODE=off`) until issued. |
| `ANTHROPIC_API_KEY` | Anthropic Console | Optional AI help: content notes, brief reading, assistant answers | Optional. Without it the rule-based versions run. |
| Email provider key | The email service you pick | Sign-in codes and notifications by email | `EMAIL_DRIVER=log` until an adapter is added. |
| Expo access token | Expo account | Push notifications (`PUSH_DRIVER=expo`) | Optional. |
| Object storage keys | Cloud storage provider | Uploaded files in production | The local-disk driver is for development only. |
| Apple Developer and Google Play accounts | Apple, Google | Publishing the apps | Company accounts, with two-factor sign-in on. |
| Domain and hosting accounts | Registrar, host | The site and API | Company accounts, with two-factor sign-in on. |

## 5. Values that are public

`EXPO_PUBLIC_API_URL` and `NEXT_PUBLIC_API_URL` are the address of the API and nothing else.
Anything starting with `EXPO_PUBLIC_` or `NEXT_PUBLIC_` is shipped inside the app or site and
can be read by anyone, so a secret must never be given one of those names.

## 6. Handling rules

- Real values go in the host's secret store and the password manager. `.env` files are
  git-ignored and are for local development only.
- Give each person and each system the least access it needs. The production database
  password is known to the server and at most two people.
- Rotate a secret immediately if it may have been seen by someone who should not have it, and
  on a schedule (at least yearly) otherwise.
- If a secret is ever committed to Git, treat it as leaked: rotate it. Deleting the commit is
  not enough.

See `SECURITY.md` for what the code protects and what must be set up around it.


## 7. Messaging provider (SMS and WhatsApp)

Real delivery of phone codes needs an account with a messaging provider. Its keys are server secrets (never `EXPO_PUBLIC_*`). Until a real adapter replaces `LogPhoneProvider`, codes are only logged in sandbox and never sent. Register a UAE sender ID for SMS and get a WhatsApp template approved before launch.
