/** Build step (Node): migrate a fresh PGlite database, run the real demo seed, export rows as JSON. */
import { PGlite } from '@electric-sql/pglite';
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs';
import { DEMO_ENV, demoMigration, parsers, type DemoData } from './pglite-setup';

const out = process.argv[2]!;
const dir = process.argv[3]!;
mkdirSync(out, { recursive: true });
Object.assign(process.env, DEMO_ENV);

const migrations = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort().map((f) => demoMigration(readFileSync(`${dir}/${f}`, 'utf8')));
const db = await PGlite.create({ parsers });
for (const m of migrations) await db.exec(m);
(globalThis as unknown as { __pglite: PGlite }).__pglite = db;

const done = new Promise<void>((r) => ((globalThis as unknown as { __onAppClose: () => void }).__onAppClose = r));
await import('../../../apps/api/src/scripts/seed');
await done;

const tables: DemoData['tables'] = {};
const names = await db.query<{ t: string }>(`SELECT table_name AS t FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE' ORDER BY 1`);
for (const { t } of names.rows) {
  const r = await db.query<{ rows: unknown[] }>(`SELECT coalesce(json_agg(x), '[]'::json) AS rows FROM "${t}" x`);
  tables[t] = r.rows[0]!.rows;
}
const seqs = await db.query<{ s: string; v: number | null }>(`SELECT sequencename AS s, last_value AS v FROM pg_sequences WHERE schemaname='public'`);
const objects = (globalThis as unknown as { __demoObjects: Map<string, Uint8Array> }).__demoObjects;
const data: DemoData = {
  seededAt: (await db.query<{ t: string }>(`SELECT now()::text AS t`)).rows[0]!.t,
  migrations,
  tables,
  sequences: Object.fromEntries(seqs.rows.map((r) => [r.s, r.v])),
  files: Object.fromEntries([...objects].map(([k, v]) => [k, Buffer.from(v).toString('base64')])),
};
writeFileSync(`${out}/demo-data.json`, JSON.stringify(data));
await db.close();
console.log('exported', Object.keys(tables).length, 'tables,', objects.size, 'files');
