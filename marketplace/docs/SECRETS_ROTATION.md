# Keeping secrets secret: inventory, rotation and incident steps

Rule one: a secret is typed only into the hosting provider's secret store or a password manager.
Never into chat, email, a ticket, a screenshot, the repository, the phone app or the staff console.
`pnpm security:scan` and the CI job fail the build when a tracked file looks like it holds one.

## Rules

1. One set of secrets per environment (development, staging, production). Never reuse a value.
2. Generate values with a password manager or `openssl rand -base64 48`. At least 32 characters, random.
3. Production reads secrets from the host's secret store, not from a file on disk or a committed file.
4. Two-factor sign-in (authenticator app or passkey) on every account that can read or change a secret:
   the hosting provider, the code host, the payment provider, the messaging provider, UAE PASS, the
   domain registrar, the email provider.
5. Give each provider key only the permissions it needs. Use restricted keys, not owner keys.
6. Only `EXPO_PUBLIC_*` and `NEXT_PUBLIC_*` values may reach a client. They are public by design.
7. Rotate on a schedule (below), when someone with access leaves, and at once after any suspected leak.

## Inventory

| Secret | Used for | If it leaks | Rotation effect |
| --- | --- | --- | --- |
| `JWT_SECRET` | Signing sign-in tokens | Anyone can forge a session | Everyone is signed out |
| `DATA_ENCRYPTION_KEY` | Encrypts authenticator keys and provider tokens at rest | Stored authenticator keys can be read with a database copy | Needs a re-encryption run before the old key is removed. Keep both keys during the change |
| `STORAGE_SIGNING_SECRET` | Signs private file links | Anyone can open private files | Open links stop working, new ones work |
| `ANALYTICS_HASH_SECRET` | Hashes identifiers in analytics | Hashes can be reversed by guessing | Analytics identifiers restart |
| `DATABASE_URL` password | Database access | Full data access | Change in the database and the secret store, then restart |
| `UAEPASS_CLIENT_SECRET` | UAE PASS sign-in | Someone can impersonate the app to UAE PASS | Ask the UAE PASS onboarding team to reissue |
| `RESEND_API_KEY` | Sending sign-up codes and notification email | Someone can send email as our domain | Create a new key in Resend, update the secret store, restart, delete the old key |
| `RESEND_WEBHOOK_SECRET` | Checking that bounce and spam complaint reports really come from Resend | Someone could forge reports and stop mail to chosen addresses | Roll the secret in the Resend webhook settings, put the old value in `RESEND_WEBHOOK_SECRET_PREVIOUS` and the new one in `RESEND_WEBHOOK_SECRET`, restart, remove the previous value after a day |
| `ANTHROPIC_API_KEY` | Reading uploaded trade licences, and the optional AI helpers | Someone can spend our balance and read what we send for reading | Create a new key in the Claude Console, update the secret store, restart, delete the old key |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` | Text and WhatsApp codes (later) | Someone can send messages at our cost | Rotate the auth token in the Twilio console, update the secret store, restart |
| `ERROR_WEBHOOK_URL` | Receives scrubbed error reports | Someone can read error reports or post fake ones | Create a new webhook at the receiving service, update the secret store, restart, delete the old one |
| `DIDIT_WEBHOOK_SECRET` | Checking that ID check results really come from Didit | Someone could fake a result | Rotate in Didit, put the old value in `DIDIT_WEBHOOK_SECRET_PREVIOUS` and the new one in `DIDIT_WEBHOOK_SECRET`, restart, remove the previous value after a day |
| `DIDIT_API_KEY` | ID and face checks (planned) | Someone can start checks on our account and read results | Create a new key in Didit, update the secret store, restart, delete the old key |
| Payment provider keys and webhook secret | Payments | Forged payments or paid refunds | Roll in the provider dashboard, update the secret store, restart |
| Messaging provider key (SMS, WhatsApp) | Sending codes | Abuse and cost | Roll in the dashboard, update, restart |
| Email provider key | Sending email | Phishing from our domain | Roll in the dashboard, update, restart |
| Licence and identity check keys | Automatic checks | Abuse and cost, access to submitted data | Roll in the dashboard, update, restart |
| `ANTHROPIC_API_KEY` | Optional AI features | Abuse and cost | Create a new key, delete the old one |

Schedule: every 90 days for provider keys, every 180 days for the signing secrets, immediately on
any change of staff with access. Put the dates in a calendar.

## How to rotate a secret

1. Generate the new value in the password manager.
2. Put it in the staging secret store and test sign-in, a payment in sandbox, a file link and a code.
3. Put it in the production secret store and restart. For `DATA_ENCRYPTION_KEY`, follow the
   re-encryption step first.
4. Revoke the old value at the provider, or remove it from the secret store.
5. Write down the date and who did it.

Webhook secrets (`RESEND_WEBHOOK_SECRET`, `DIDIT_WEBHOOK_SECRET`) have an overlap setting so no report is lost while
the provider switches: put the old value in the matching `*_PREVIOUS` setting, the new value in the main one, restart,
and remove the `*_PREVIOUS` value after about a day. The server refuses to start if a previous value is set without a
current one, or equals it.

## If a secret may have leaked

1. Rotate it now, before finding out how it leaked.
2. Remove it from wherever it appeared (a commit does not disappear: rotate anyway).
3. Look in the audit log and provider dashboards for use you do not recognise since it leaked.
4. For `JWT_SECRET` or `STORAGE_SIGNING_SECRET`: also review staff accounts and recent file openings.
5. If personal data may have been read, a lawyer must decide whether the UAE data protection law
   requires notice to the regulator and the people affected. Do this within hours, not days.
6. Write down what happened and what changed.

## Checks that run automatically

- `pnpm security:scan`: fails when a tracked file looks like a key, token or private key.
- `pnpm security:audit`: fails on a high or critical dependency advisory that reaches the server,
  the staff console or the shared package. Findings that reach only the phone app's build tooling are
  listed. They run on the developer's machine during a build, not on the server or in the app.
- The server refuses to start in production with placeholder, short or reused secrets.

## Creating the first secrets

The four secrets the server makes for itself (`JWT_SECRET`, `DATA_ENCRYPTION_KEY`,
`STORAGE_SIGNING_SECRET`, `ANALYTICS_HASH_SECRET`) come from `pnpm secrets:generate`. It writes
random values to an owner-only file and never prints them. Copy them into the password manager and
the host's secret store, then delete the file. Keys from other companies (payment, messaging, email,
UAE PASS, licence and identity checks) are issued in those companies' dashboards after the account
owner signs up.
