import pg from 'pg';

// int8 (bigint) -> number. All money is stored in minor units well below 2^53.
pg.types.setTypeParser(20, (v) => Number(v));
// date -> plain 'YYYY-MM-DD' string (avoid timezone shifts).
pg.types.setTypeParser(1082, (v) => v);

export type Row = Record<string, unknown>;

/** Thin query helper over a pool or a transaction client. */
export class Sql {
  constructor(private readonly q: pg.Pool | pg.PoolClient) {}

  async many<T = Row>(text: string, params: unknown[] = []): Promise<T[]> {
    const r = await this.q.query(text, params as unknown[]);
    return r.rows as T[];
  }

  async maybe<T = Row>(text: string, params: unknown[] = []): Promise<T | null> {
    const rows = await this.many<T>(text, params);
    return rows[0] ?? null;
  }

  async one<T = Row>(text: string, params: unknown[] = []): Promise<T> {
    const row = await this.maybe<T>(text, params);
    if (!row) throw new Error('Expected one row, got none');
    return row;
  }

  async exec(text: string, params: unknown[] = []): Promise<number> {
    const r = await this.q.query(text, params as unknown[]);
    return r.rowCount ?? 0;
  }
}

export class Database {
  readonly pool: pg.Pool;
  readonly sql: Sql;

  constructor(connectionString: string) {
    this.pool = new pg.Pool({ connectionString, max: 10 });
    this.sql = new Sql(this.pool);
  }

  /** Run `fn` in a SERIALIZABLE-safe transaction (READ COMMITTED + explicit row locks). */
  async tx<T>(fn: (sql: Sql) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await fn(new Sql(client));
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw err;
    } finally {
      client.release();
    }
  }

  async close() {
    await this.pool.end();
  }
}
