/** Minimal forward-only SQL migration runner. Usage: tsx src/scripts/migrate.ts [--reset] */
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

export async function migrate(databaseUrl: string, opts: { reset?: boolean; log?: (m: string) => void } = {}) {
  const log = opts.log ?? console.log;
  const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../db/migrations');
  const client = new pg.Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    if (opts.reset) {
      if (process.env.NODE_ENV === 'production') throw new Error('Refusing to reset a production database');
      await client.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
      log('Database reset');
    }
    await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`);
    const applied = new Set((await client.query<{ name: string }>('SELECT name FROM schema_migrations')).rows.map((r) => r.name));
    const files = (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort();
    for (const f of files) {
      if (applied.has(f)) continue;
      const sql = await readFile(path.join(dir, f), 'utf8');
      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [f]);
        await client.query('COMMIT');
        log(`Applied ${f}`);
      } catch (e) {
        await client.query('ROLLBACK');
        throw new Error(`Migration ${f} failed: ${(e as Error).message}`);
      }
    }
  } finally {
    await client.end();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const url = process.env.DATABASE_URL ?? 'postgres://cm:cm@localhost:5432/creator_marketplace';
  migrate(url, { reset: process.argv.includes('--reset') })
    .then(() => console.log('Migrations complete'))
    .catch((e) => {
      console.error(e);
      process.exit(1);
    });
}
