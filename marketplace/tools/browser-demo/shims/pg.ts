/**
 * `pg` stand-in backed by one PGlite instance (globalThis.__pglite). PGlite has a single
 * session, so transactions hold a lock that plain queries wait for.
 */
import type { PGlite } from '@electric-sql/pglite';

const db = () => {
  const g = (globalThis as unknown as { __pglite?: PGlite }).__pglite;
  if (!g) throw new Error('PGlite is not initialised');
  return g;
};

let locked: Promise<void> | null = null;
async function waitUnlocked() {
  // A query issued from inside a transaction through the pool would wait forever; give up
  // after a short wait and run it in the open session (the demo has a single user).
  const start = Date.now();
  while (locked && Date.now() - start < 2500) await Promise.race([locked, new Promise((r) => setTimeout(r, 50))]);
}

async function run(text: string, params: unknown[] = []) {
  const r = await db().query(text, params as unknown[]);
  return { rows: r.rows, rowCount: r.affectedRows ?? r.rows.length };
}

class Pool {
  constructor(_opts?: unknown) {}
  async query(text: string, params?: unknown[]) {
    await waitUnlocked();
    return run(text, params);
  }
  async connect() {
    while (locked) await locked;
    let release!: () => void;
    locked = new Promise<void>((r) => (release = r));
    let done = false;
    return {
      query: (text: string, params?: unknown[]) => run(text, params),
      release: () => {
        if (done) return;
        done = true;
        locked = null;
        release();
      },
    };
  }
  async end() {}
}

const types = { setTypeParser(_oid: number, _fn: unknown) {} };
export default { Pool, types };
export { Pool, types };
