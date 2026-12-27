import { z } from 'zod';
import type { AppContext } from '../context';
import { verifySvixAny } from '../lib/svix';

const eventSchema = z.object({
  type: z.string().max(80),
  data: z
    .object({
      email_id: z.string().max(200).optional(),
      to: z.array(z.string().max(320)).max(50).optional(),
      bounce: z.object({ type: z.string().max(40).optional() }).partial().optional(),
    })
    .passthrough(),
});

export type EmailEventResult = 'ignored' | 'delivered' | 'delayed' | 'bounced' | 'suppressed_bounce' | 'complained';

/**
 * Handles a signed delivery report from the email provider. A permanent bounce stops all mail to that
 * address. A spam complaint stops product news to it and turns the person's news setting off. Reports can
 * arrive twice or out of order, so every change here is safe to repeat.
 */
export async function handleEmailWebhook(
  ctx: AppContext,
  rawBody: string,
  headers: { id?: string; timestamp?: string; signature?: string },
): Promise<EmailEventResult | 'invalid'> {
  const secret = ctx.cfg.RESEND_WEBHOOK_SECRET;
  if (!secret || !verifySvixAny([secret, ctx.cfg.RESEND_WEBHOOK_SECRET_PREVIOUS], headers, rawBody)) return 'invalid';
  let parsed: z.infer<typeof eventSchema>;
  try {
    parsed = eventSchema.parse(JSON.parse(rawBody));
  } catch {
    return 'ignored';
  }
  const { type, data } = parsed;
  const ref = data.email_id;
  const recipients = (data.to ?? []).map((a) => a.toLowerCase());
  const setStatus = async (status: string) => {
    if (ref) await ctx.db.sql.exec(`UPDATE outbound_messages SET delivery_status=$2, delivery_updated_at=now() WHERE provider_reference=$1 AND delivery_status IS DISTINCT FROM 'complained'`, [ref, status]);
  };

  if (type === 'email.delivered') {
    await setStatus('delivered');
    return 'delivered';
  }
  if (type === 'email.delivery_delayed') {
    await setStatus('delayed');
    return 'delayed';
  }
  if (type === 'email.bounced') {
    await setStatus('bounced');
    // A temporary problem (full mailbox, server down) is not a reason to stop writing to someone.
    if (String(data.bounce?.type ?? '').toLowerCase() !== 'permanent') return 'bounced';
    for (const email of recipients) {
      await ctx.db.sql.exec(`INSERT INTO email_suppressions (email, reason, detail) VALUES ($1,'bounced','permanent bounce') ON CONFLICT (email) DO UPDATE SET reason='bounced', detail='permanent bounce'`, [email]);
    }
    return 'suppressed_bounce';
  }
  if (type === 'email.complained') {
    await setStatus('complained');
    for (const email of recipients) {
      await ctx.db.sql.exec(`INSERT INTO email_suppressions (email, reason, detail) VALUES ($1,'complained','spam complaint') ON CONFLICT (email) DO UPDATE SET reason=CASE WHEN email_suppressions.reason='bounced' THEN 'bounced' ELSE 'complained' END`, [email]);
      await ctx.db.sql.exec(`UPDATE users SET marketing_consent=false WHERE lower(email)=$1`, [email]);
    }
    return 'complained';
  }
  return 'ignored';
}
