# Creator Marketplace — mobile app

The customer app for businesses and creators. It runs on iOS, Android and the web. It is built with Expo SDK 54, Expo Router v6, React Native 0.81, TanStack Query v5 and react-hook-form with zod (schemas come from `@cm/shared`).

## Running it

Run everything from the monorepo root first: `pnpm install`. The API must be running too: `apps/api` serves on `http://localhost:4000` by default.

```bash
cd apps/mobile
npx expo start            # QR code for Expo Go / dev client, then press i (iOS) or a (Android)
npx expo start --ios      # iOS simulator (macOS + Xcode)
npx expo start --android  # Android emulator (Android Studio)
npx expo start --web      # browser at http://localhost:8081
```

**Physical device:** `localhost` on the phone means the phone itself. Point the app at your computer's LAN address:

```bash
EXPO_PUBLIC_API_URL=http://192.168.1.20:4000 npx expo start
```

The API's CORS allow-list must include the web origin you use. The defaults are `:8081` and `:19006`.

**Android emulator:** use `EXPO_PUBLIC_API_URL=http://10.0.2.2:4000`.

### Checks

```bash
npx tsc --noEmit                 # types
npx eslint .                     # lint
npx vitest run                   # unit tests for pure helpers (src/**/*.test.ts)
npx expo export --platform web   # production web bundle in dist/
```

## Configuration

| Variable | Default | Purpose |
| --- | --- | --- |
| `EXPO_PUBLIC_API_URL` | `http://localhost:4000` | Base URL of the API |

That is the only variable. The app holds no secrets. Everything sensitive stays on the server: payment provider keys, fee rates and payout logic. Public config comes from `GET /v1/config`: categories, emirates, legal URLs, `paymentMode` and fee mode.

## Structure

```
app/                  Expo Router routes
  (auth)/             welcome, register, verify, sign-in, forgot/reset password
  (tabs)/             role-based tabs (business: Discover, Deals, Stats, Help; creator: Opportunities, Deals, Earnings, Help, Profile)
  onboarding/         business details/preferences, creator hub, profile, socials, portfolio, packages, payout
  deal/[id]/          deal detail, checkout, counter, review, upload, post link, post review, stats, dispute, rate
  creator/[id], offer/new, campaign/[id], messages/, notifications, support/, article/[slug], account, saved
  checkout/return, payout/return   deep-link targets
src/api/              fetch client (auth + refresh), error mapping, query hooks
src/auth/             AuthProvider and token storage
src/components/       design-system primitives (Text, Button, Card, Field, Screen, states, dialogs…)
src/features/         feature components (deal sections, quote breakdown, upload queue…)
src/lib/              pure helpers (formatting, deal grouping, payment classification, offer form)
src/theme/            design tokens (colours, spacing, type, radii)
```

## Auth and token storage

- **Sign-in and registration** return an access token (15-minute TTL) and a refresh token.
- **Access token:** kept in memory only.
- **Refresh token storage:**
  - On iOS and Android, the refresh token is stored with `expo-secure-store` (Keychain / Keystore) under `cm.session.v1`.
  - On web, nothing is persisted. Tokens live in memory, so reloading the page signs you out. This is deliberate: there is no localStorage token for injected scripts to read.
- **App start:** the app restores the stored refresh token, calls `POST /v1/auth/refresh`, then loads `GET /v1/me`.
- **401 handling:** when a request gets a 401, `src/api/client.ts` refreshes once and retries the request.
  - Refreshes are single-flight. Concurrent 401s share one refresh call, because the API revokes the whole token family if a rotated refresh token is reused.
  - If the refresh fails, tokens are cleared and the user is sent to sign-in.
- **Sign-out:** calls `POST /v1/auth/logout` with the refresh token, then clears local state and the query cache.
- **Routing after sign-in** (`src/lib/routing.ts`):
  - unverified users go to `/verify`;
  - users who haven't finished setup go to onboarding;
  - everyone else goes to their role's home tab.

## Money and payments

- **Amounts:** all amounts are integer fils, formatted with `formatAED` from `@cm/shared`.
- **No client-side money logic:** the app never computes prices, fees or payouts.
  - The offer builder shows `POST /v1/offers/quote`.
  - Checkout shows `GET /v1/deals/:id/checkout`.
  - Creators see the net payout from the creator-side quote on the deal.
- **Creating the checkout:** `POST /v1/deals/:id/checkout` sends:
  - `expectedTotal`, taken from the displayed quote (a `409 QUOTE_CHANGED` reloads the quote);
  - `agreeToTerms: true`;
  - a random `idempotencyKey`.
- **Opening hosted checkout:**
  - Native uses `WebBrowser.openAuthSessionAsync(checkoutUrl, creatormarketplace://checkout/return…)`.
  - Web uses `openBrowserAsync`.
- **Return handling** (`src/features/checkout/usePaymentConfirmation.ts`): the redirect itself is never treated as success.
  1. Call `POST /v1/payments/:id/return`.
  2. Poll `GET /v1/deals/:id` (with `GET /v1/payments/:id`) every 2 s for up to 90 s, showing "Confirming your payment…".
  3. Show success only when the deal reaches `payment_funded` or later.
  4. A failed or cancelled payment gets its own screen with a retry.
  5. If polling times out, the app says so and offers to check again.
- **Deep links:** `creatormarketplace://checkout/return?dealId=…&paymentId=…` routes to `app/checkout/return.tsx`, which forwards to the deal's checkout screen. That screen then runs the same confirmation.
- **Creator payout setup:**
  1. `POST /v1/creator/payout-onboarding` returns a provider URL.
  2. The app opens it in the system browser.
  3. `creatormarketplace://payout/return` brings the creator back to `/onboarding/payout`, which refreshes the account status.
- **Sandbox:** when `/v1/config` reports `paymentMode: "sandbox"`, checkout and deal screens show "Sandbox payment — no real money moves".

## Trust labels

- **Creator metrics** show their source, e.g. "Creator provided".
  - A "Verified" badge appears only when the API marks the profile or metric as verified.
  - Social stats are labelled as not independently verified.
- **Demo records** (`isDemo: true`) carry a "Sample" label.

## Uploads

1. `POST /v1/uploads` with purpose, file name, MIME type and size. The response is an `uploadId` and a signed `uploadUrl`.
2. Upload the raw bytes to that URL:
   - native uses `expo-file-system` `createUploadTask` (PUT with progress);
   - web fetches the blob and PUTs it.

The client checks size and type against `UPLOAD_LIMITS` before uploading. The server enforces the real limits.
