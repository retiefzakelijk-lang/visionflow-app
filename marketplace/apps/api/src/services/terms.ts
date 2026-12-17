import type { LegalDocKind } from '@cm/shared';
import { TERMS_VERSION } from '@cm/shared';
import type { Sql } from '../db';

/**
 * Records that a person accepted the current version of each document, with the time and the
 * context (sign-up or payment). The rows are never edited, so they show what was accepted when.
 */
export async function recordAcceptance(
  sql: Sql,
  userId: string,
  documents: LegalDocKind[],
  context: 'signup' | 'payment' | 'update',
  opts: { ip?: string | null; dealId?: string | null } = {},
): Promise<void> {
  for (const document of documents) {
    await sql.exec(
      `INSERT INTO terms_acceptances (user_id, document, version, context, deal_id, ip) VALUES ($1,$2,$3,$4,$5,$6)`,
      [userId, document, TERMS_VERSION, context, opts.dealId ?? null, opts.ip ?? null],
    );
  }
}
