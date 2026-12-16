import { createHmac } from 'node:crypto';
import type { Sql } from '../db';

/**
 * Privacy-conscious product analytics (spec §24): pseudonymous subject hash, no messages,
 * documents, bank details or content. Properties must be non-personal.
 */
export async function track(
  sql: Sql,
  secret: string,
  name: string,
  userId: string | null,
  properties: Record<string, string | number | boolean | null> = {},
) {
  const subject = userId ? createHmac('sha256', secret).update(userId).digest('hex').slice(0, 32) : null;
  await sql.exec(`INSERT INTO product_events (name, subject_hash, properties) VALUES ($1,$2,$3)`, [name, subject, properties]);
}
