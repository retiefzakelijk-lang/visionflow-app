import type { AppContext } from '../context';
import type { Sql } from '../db';

/**
 * Tells the account owner about a security event by email. Never throws: a mail failure must not
 * undo or block the action that caused it. The text names what happened and what to do, and never
 * contains a code, link or secret.
 */
export async function notifySecurity(ctx: AppContext, userId: string, subject: string, what: string): Promise<void> {
  try {
    const user = await ctx.db.sql.maybe<{ email: string; status: string }>(`SELECT email, status FROM users WHERE id=$1`, [userId]);
    if (!user || user.status === 'deleted') return;
    await ctx.email.send({
      to: user.email,
      template: 'security_alert',
      subject,
      body: `${what} If this was you, no action is needed. If it was not, reset your password now and contact support.`,
    });
  } catch {
    /* alerts are best effort */
  }
}

/** Short, readable device text from a user agent. The raw string is never returned. */
export function deviceLabel(ua: string | null): string {
  if (!ua) return 'Unknown device';
  const os = /iPhone|iPad|iOS/i.test(ua) ? 'iPhone or iPad' : /Android/i.test(ua) ? 'Android' : /Windows/i.test(ua) ? 'Windows' : /Mac OS|Macintosh/i.test(ua) ? 'Mac' : /Linux/i.test(ua) ? 'Linux' : null;
  const app = /Expo|okhttp|CFNetwork/i.test(ua) ? 'App' : /Chrome|Safari|Firefox|Edg/i.test(ua) ? 'Browser' : null;
  return [app, os].filter(Boolean).join(' on ') || 'Unknown device';
}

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
