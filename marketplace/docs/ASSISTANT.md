# Help assistant

A chat in the Help tab ("Ask the assistant") for businesses and creators.

## What it answers from

1. **Help articles** (`help_articles`, 21 published). These are its knowledge. To teach it something
   new, add or edit an article. Wrong or missing articles mean wrong or missing answers.
2. **Platform settings**: the current fee and who pays it, the cash-out hold, sandbox or live,
   the support email and policy links.
3. **The asking person's own account**: their deals and the next step on each, where a creator's
   money is, and their verification status. Never anyone else's.

## Two modes

| Mode | When | How it answers |
| --- | --- | --- |
| Help articles (default) | No AI key, or the admin switch is off | Finds the best matching article with keyword and synonym matching (`packages/shared/src/assistant.ts`) and quotes it, adds the person's own deal, wallet or verification facts when the question is about them, and links the articles. If nothing matches it says so and offers "Talk to a person". |
| AI answers | `ANTHROPIC_API_KEY` is set on the server and an admin turns on Settings, Content checks and cash out, Help assistant | Claude writes the answer from the three sources above and the last ten messages. If the call fails, the assistant falls back to the help-article mode. |

The app tells the customer which mode wrote the answer.

## What it cannot do

- It has no tools. It cannot change a deal, start a payout, issue a refund or edit an account.
- Refunds, disputes, fraud reports, legal threats and account closure always show "Talk to a
  person", in both modes, whatever the model says (`needsHuman` in the shared package).
- It is told not to give legal or tax advice and not to describe the platform as holding money.
- Article slugs returned by the model are checked against the real articles before they are shown.

## Limits to know

- "Everything" means everything in the help articles and the person's account. It will not answer
  general questions about marketing, law or other products, and says so.
- The AI mode has only been tested with a stand-in model. Run it against the real API and review
  a sample of answers before turning it on for customers.
- Conversations are stored per user (`assistant_messages`, last 200 messages) so staff can audit
  them later; the customer can clear theirs.

## API

- `GET /v1/assistant/messages` conversation, mode and suggested questions
- `POST /v1/assistant/messages` `{ message }` (15 a minute per client)
- `DELETE /v1/assistant/messages`
- `PUT /v1/admin/settings/assistant` `{ aiAnswers }` (staff with `settings.manage`, audited)
