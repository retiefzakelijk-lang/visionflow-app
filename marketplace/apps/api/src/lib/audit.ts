import type { Sql } from '../db';

export interface AuditActor {
  id: string | null;
  role: string;
  ip?: string | null;
}

export async function audit(
  sql: Sql,
  actor: AuditActor,
  action: string,
  subjectType: string,
  subjectId: string | null,
  metadata: Record<string, unknown> = {},
) {
  await sql.exec(
    `INSERT INTO audit_logs (actor_user_id, actor_role, action, subject_type, subject_id, metadata, ip) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
    [actor.id, actor.role, action, subjectType, subjectId, metadata, actor.ip ?? null],
  );
}
