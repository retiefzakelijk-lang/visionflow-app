import type { NotificationType } from '@cm/shared';
import type { AppContext } from '../context';
import type { Sql } from '../db';

/**
 * Creates an in-app notification and attempts push delivery according to preferences.
 * Delivery state is stored on the notification row. Push failures never break the caller.
 */
export async function notify(
  ctx: AppContext,
  sql: Sql,
  userId: string,
  type: NotificationType,
  vars: Record<string, string>,
  dealId: string | null = null,
) {
  const tpl = await sql.maybe<{ title: string; body: string }>(`SELECT title, body FROM notification_templates WHERE type=$1`, [type]);
  const fill = (s: string) => s.replace(/\{\{(\w+)\}\}/g, (_, k: string) => vars[k] ?? '');
  const title = fill(tpl?.title ?? type);
  const body = fill(tpl?.body ?? '');
  const prefs = await sql.maybe<{ push: Record<string, boolean> }>(`SELECT push FROM notification_preferences WHERE user_id=$1`, [userId]);
  const pushEnabled = prefs?.push?.[type] !== false;
  const tokens = pushEnabled ? await sql.many<{ token: string }>(`SELECT token FROM push_tokens WHERE user_id=$1`, [userId]) : [];
  const row = await sql.one<{ id: string }>(
    `INSERT INTO notifications (user_id, type, title, body, deal_id, push_status) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
    [userId, type, title, body, dealId, !pushEnabled ? 'disabled' : tokens.length ? 'not_sent' : 'no_token'],
  );
  if (tokens.length) {
    // Fire-and-forget after the transaction; status recorded best-effort.
    setImmediate(async () => {
      const status = await ctx.push.send(tokens.map((t) => t.token), { title, body, data: { dealId, type } }).catch(() => 'failed' as const);
      await ctx.db.sql.exec(`UPDATE notifications SET push_status=$2 WHERE id=$1`, [row.id, status]).catch(() => undefined);
    });
  }
}
