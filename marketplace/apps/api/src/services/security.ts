import type { Sql } from '../db';

export interface ChainStatus {
  ok: boolean;
  checked: number;
  firstBrokenSeq: number | null;
  reason: string | null;
}

/** Recomputes the audit hash chain. A changed row, a removed row or a reordered row is reported. */
export async function verifyAuditChain(sql: Sql): Promise<ChainStatus> {
  const rows = await sql.many<{ seq: string; prev_hash: string; row_hash: string; calc: string; p: string | null }>(
    `SELECT a.seq, a.prev_hash, a.row_hash, audit_hash(a.prev_hash, a) AS calc, lag(a.row_hash) OVER (ORDER BY a.seq) AS p
       FROM audit_logs a WHERE a.row_hash IS NOT NULL ORDER BY a.seq`,
  );
  for (const r of rows) {
    if (r.calc !== r.row_hash) return { ok: false, checked: rows.length, firstBrokenSeq: Number(r.seq), reason: 'A row was changed' };
    if (r.prev_hash !== (r.p ?? 'genesis')) return { ok: false, checked: rows.length, firstBrokenSeq: Number(r.seq), reason: 'A row before this one is missing' };
  }
  return { ok: true, checked: rows.length, firstBrokenSeq: null, reason: null };
}
