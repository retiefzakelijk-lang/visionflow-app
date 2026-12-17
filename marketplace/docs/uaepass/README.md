# UAE PASS onboarding pack

Prepared for the UAE PASS integration request submitted by Zinnour F.Z.E. Send these when the UAE
PASS team asks for the questionnaire, workflow diagram and UI mockups. Items marked OWNER need an
answer only the company can give. Do not send this file with the OWNER marks still in it.

## Files

- `workflow.png` (source `workflow.mmd`): sequence diagram of the flow.
- `mockups.png` (source `mockups.html`): the four screens of the flow.

## Service summary

| Question | Answer |
| --- | --- |
| Entity | Zinnour F.Z.E, Ajman Free Zone |
| Service name | Creator Marketplace |
| What it does | An online marketplace where UAE businesses hire content creators and influencers. Both sides must be verified. |
| UAE PASS use | Sign in, and identity verification of creators and of business signatories |
| Users | Creators (individuals, 18 or older) and business representatives |
| Channels | Mobile app (iOS, Android) and web. Both open the UAE PASS app or web page |
| Flow | OAuth 2.0 authorisation code, server to server token exchange |
| Scope requested | `urn:uae:digitalid:profile:general` |
| Data read | UAE PASS uuid, account level (SOP1, SOP2, SOP3), name, email |
| Data not read or stored | Emirates ID number is deliberately not read or stored |
| Verification rule | Account level SOP2 or SOP3 marks the identity as verified. SOP1 does not |
| Account linking key | UAE PASS uuid only |
| Redirect URI | OWNER: `https://<api domain>/v1/auth/uaepass/callback` once the domain exists |
| Environments | Staging first (test accounts only), production after your assessment |
| Contact | retief.business@outlook.com |
| Trade licence | OWNER: attach the valid trade licence |

## Security answers

- Authorisation code flow with a one-time `state`, ten minutes validity, single use.
- Token exchange and profile read happen on our server. The client secret never reaches an app.
- Nothing is trusted from the redirect itself. The server reads the profile from UAE PASS.
- The client secret lives only in the server's secret store. It can be rotated (see `docs/SECRETS_ROTATION.md`).
- All traffic over HTTPS. Strict security headers, rate limits on sign-in endpoints.
- Staff actions are audited. Staff need two step sign-in.
- The app shows UAE PASS only when onboarding is complete (a switch is off by default).

## Data protection answers

- Purpose: confirm who the user is, prevent fake accounts, pay the right person.
- Stored: UAE PASS uuid, account level, name, email, link date.
- Retention of ID document files: deleted automatically after a configurable number of days.
  Only the result is kept. OWNER: confirm the period with a lawyer.
- Privacy notice and terms are shown at sign-up and are in the app: see `packages/shared/src/legal-docs.ts`.
  They are drafts. OWNER: have a lawyer review before launch.

## Status of the build

- Built and tested against a fake UAE PASS server. Not yet tested against the real staging service.
- Staging assessment still to do after credentials are issued.
