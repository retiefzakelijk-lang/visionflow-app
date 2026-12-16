# Browser demo build

Builds a clickable demo of the mobile app that runs entirely in one browser tab:

- **Database:** [PGlite](https://pglite.dev) (Postgres compiled to WebAssembly), created from
  `db/migrations`. It is filled from a JSON export of the normal demo seed
  (`apps/api/src/scripts/seed.ts`), which runs at build time.
- **API:** the real `apps/api` route handlers and services, bundled for the browser. Small shims
  replace Fastify (`shims/fastify.ts`), `pg` (`shims/pg.ts`, over PGlite), `node:crypto`
  (`shims/crypto.ts`, via `@noble/hashes`) and disk storage (`runtime/memory-storage.ts`).
- **App:** the Expo web export of `apps/mobile`, in an iframe. `runtime/app-bridge.ts` sends its
  API requests to the outer page with `postMessage`. It shows the sandbox provider's checkout and
  payout pages in a sheet, because pop-ups are blocked, and signs in a chosen sample account.

Everything is labelled as a demo. Payments use the sandbox provider and its signed webhooks, as
they do locally. Data lives in memory, and reloading starts over. Timestamps move forward on load,
so deadlines look the same as on the day of the build.

The secrets in `runtime/pglite-setup.ts` are throwaway values for this self-contained demo and are
never used by a deployed environment.

## Build

```
cd marketplace/apps/mobile
EXPO_PUBLIC_API_URL=https://api.demo.invalid npx expo export --platform web --output-dir /tmp/expo-web

cd ../../tools/browser-demo
npm install
EXPO_WEB_DIR=/tmp/expo-web npm run build        # writes dist/
```

Serve `dist/` from any static host, for example `python3 -m http.server -d dist`. The host must
serve `.wasm` and `.json`. PGlite's filesystem bundle is shipped as base64 JSON
(`pglite-data.json`) so that hosts limited to common file types can serve it.

## Differences from a real deployment

- `users.email` is `text` rather than `citext`, and the pgcrypto and citext extensions are not
  loaded. The API lower-cases emails on input, and the schema does not use pgcrypto functions.
- There are no background jobs, so reminders and auto-release timers do not run.
- The admin console is not included.
