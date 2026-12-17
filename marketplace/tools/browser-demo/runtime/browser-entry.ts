/**
 * Browser demo runtime. Boots PGlite from the pre-seeded snapshot, builds the real API
 * (apps/api) on top of it, and routes the app's requests for API_ORIGIN into it.
 * Nothing leaves the page; reloading starts again from the snapshot.
 */
import { PGlite } from '@electric-sql/pglite';
import { buildApp } from '../../../apps/api/src/server';
import { loadConfig } from '../../../apps/api/src/config';
import { DEMO_ENV, parsers, type DemoData } from './pglite-setup';
import { objects } from './memory-storage';
import type { FastifyInstance, InjectResponse } from '../shims/fastify';

export const API_ORIGIN = DEMO_ENV.PUBLIC_API_URL;

type Progress = (label: string, fraction: number) => void;

async function download(url: URL, onBytes: (n: number) => void): Promise<Blob> {
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`Could not load ${url.pathname} (${res.status})`);
  const reader = res.body.getReader();
  const parts: Uint8Array[] = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    onBytes(value.length);
  }
  return new Blob(parts as BlobPart[]);
}

export async function boot(base: URL, progress: Progress) {
  const sizes = { 'pglite.wasm': 9_465_583, 'pglite-data.json': 8_400_000, 'initdb.wasm': 299_102, 'demo-data.json': 300_000 };
  const total = Object.values(sizes).reduce((a, b) => a + b, 0);
  let got = 0;
  const tick = (n: number) => {
    got += n;
    progress('Loading the demo', Math.min(0.8, (got / total) * 0.8));
  };
  const file = (name: string) => download(new URL(name, base), tick);
  const [wasm, fsJson, initdb, dataBlob] = await Promise.all([file('pglite.wasm'), file('pglite-data.json'), file('initdb.wasm'), file('demo-data.json')]);
  progress('Starting the database', 0.82);
  const [pgliteWasmModule, initdbWasmModule] = await Promise.all([
    WebAssembly.compile(await wasm.arrayBuffer()),
    WebAssembly.compile(await initdb.arrayBuffer()),
  ]);
  // PGlite's filesystem bundle, stored as base64 in JSON so the artifact host can serve it.
  const fsB64 = (JSON.parse(await fsJson.text()) as { base64: string }).base64;
  const fsBundle = new Blob([Uint8Array.from(atob(fsB64), (c) => c.charCodeAt(0)) as BlobPart]);
  const db = await PGlite.create({ pgliteWasmModule, initdbWasmModule, fsBundle, parsers });
  (globalThis as unknown as { __pglite: PGlite }).__pglite = db;

  const data = JSON.parse(await dataBlob.text()) as DemoData;
  progress('Creating the schema', 0.86);
  for (const m of data.migrations) await db.exec(m);
  progress('Loading sample data', 0.92);
  const tables = Object.keys(data.tables);
  await db.exec(`SET session_replication_role = replica; TRUNCATE ${tables.map((t) => `"${t}"`).join(', ')} CASCADE;`);
  for (const t of tables) {
    if (!data.tables[t]!.length) continue;
    await db.query(`INSERT INTO "${t}" SELECT * FROM json_populate_recordset(null::"${t}", $1::json)`, [JSON.stringify(data.tables[t])]);
  }
  for (const [seq, v] of Object.entries(data.sequences)) if (v != null) await db.query(`SELECT setval($1, $2)`, [`public."${seq}"`, v]);

  // The data was made at build time; move every timestamp forward so deadlines and
  // "2 hours ago" labels read the same today as on the day it was made.
  await db.query(
    `DO $$
     DECLARE r record; delta interval := now() - '${data.seededAt.replace(/'/g, '')}'::timestamptz;
     BEGIN
       FOR r IN SELECT table_name, column_name FROM information_schema.columns c
                 JOIN information_schema.tables t USING (table_schema, table_name)
                 WHERE c.table_schema='public' AND t.table_type='BASE TABLE' AND c.data_type='timestamp with time zone' LOOP
         EXECUTE format('UPDATE %I SET %I = %I + $1 WHERE %I IS NOT NULL', r.table_name, r.column_name, r.column_name, r.column_name) USING delta;
       END LOOP;
     END $$;`,
  );
  await db.exec(`SET session_replication_role = DEFAULT;`);

  for (const [k, b64] of Object.entries(data.files)) objects.set(k, Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));

  progress('Starting the API', 0.96);
  const cfg = loadConfig(DEMO_ENV as unknown as NodeJS.ProcessEnv);
  const app = (await buildApp({ cfg })) as unknown as FastifyInstance;
  await app.ready();
  progress('Ready', 1);
  return app;
}

export interface ApiCall { type: 'demo-api'; id: number; method: string; url: string; headers: Record<string, string>; body: ArrayBuffer | null }
export interface ApiResult { type: 'demo-api-res'; id: number; status: number; headers: Record<string, string>; body: ArrayBuffer }

/** Serve API calls posted by the app frame. Only messages from `frame` are answered. */
export interface OutboundMessage { id: string; channel: string; recipient: string; subject: string | null; body: string | null; createdAt: string }

/**
 * Serve API calls posted by the app frame. Only messages from `frame` are answered.
 * The demo has no real email or SMS: after each call, messages the API recorded in
 * outbound_messages are handed to `onOutbound` so the page can show them.
 */
export function serve(app: FastifyInstance, frame: () => Window | null, onOutbound: (m: OutboundMessage[]) => void = () => {}) {
  const db = (globalThis as unknown as { __pglite: PGlite }).__pglite;
  const seen = new Set<string>();
  const since = db.query<{ t: string }>(`SELECT now()::text AS t`).then((r) => r.rows[0]!.t);
  const check = async () => {
    const r = await db.query<OutboundMessage>(
      `SELECT id, channel, recipient, subject, body, created_at::text AS "createdAt" FROM outbound_messages
        WHERE created_at >= $1::timestamptz AND channel IN ('email','sms','whatsapp') ORDER BY created_at`,
      [await since],
    );
    const fresh = r.rows.filter((m) => !seen.has(m.id));
    fresh.forEach((m) => seen.add(m.id));
    if (fresh.length) onOutbound(fresh);
  };
  window.addEventListener('message', async (e: MessageEvent<ApiCall>) => {
    if (!e.data || e.data.type !== 'demo-api' || e.source !== frame()) return;
    const { id, method, url, headers, body } = e.data;
    if (!url.startsWith(API_ORIGIN)) return;
    let r: InjectResponse;
    try {
      r = await app.inject({ method, url: url.slice(API_ORIGIN.length), headers, payload: body ? new Uint8Array(body) : undefined });
    } catch (err) {
      console.error(err);
      const msg = new TextEncoder().encode(JSON.stringify({ error: { code: 'INTERNAL', message: 'The demo API failed on this request.' } }));
      r = { statusCode: 500, headers: { 'content-type': 'application/json' }, rawPayload: msg, body: '', json: () => null };
    }
    const out = r.rawPayload.slice().buffer as ArrayBuffer;
    const res: ApiResult = { type: 'demo-api-res', id, status: r.statusCode, headers: r.headers, body: out };
    (e.source as Window).postMessage(res, { targetOrigin: '*', transfer: [out] });
    if (method !== 'GET') check().catch((err) => console.error(err));
  });
}
