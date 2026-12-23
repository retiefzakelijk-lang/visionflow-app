import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { sha256 } from '../auth/tokens';
import { audit } from '../lib/audit';
import { AppError } from '../lib/errors';
import { listSessions, notifySecurity, verifyAuditChain } from '../services/security';
import { requireStaff, requireUser } from '../server';

/** Sessions the owner can see and end, plus the audit chain check for staff. */
export async function securityRoutes(app: FastifyInstance) {
  const ctx = app.ctx;
  const limit = { config: { rateLimit: { max: ctx.cfg.AUTH_RATE_LIMIT_MAX, timeWindow: '1 minute' } } };

  app.get('/me/sessions', async (req) => {
    const user = requireUser(req);
    return { items: await listSessions(ctx.db.sql, user.id) };
  });

  /** Ends one session. Its refresh token stops working now; access tokens on every device are renewed within minutes. */
  app.delete('/me/sessions/:id', limit, async (req, reply) => {
    const user = requireUser(req);
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    await ctx.db.tx(async (sql) => {
      const n = await sql.maybe<{ id: string }>(
        `UPDATE refresh_tokens SET revoked_at=now() WHERE family_id=$1 AND user_id=$2 AND revoked_at IS NULL RETURNING id`,
        [id, user.id],
      );
      if (!n) throw new AppError(404, 'SESSION_NOT_FOUND', 'This session was not found or has already ended.');
      await sql.exec(`UPDATE users SET token_version=token_version+1 WHERE id=$1`, [user.id]);
      await audit(sql, { id: user.id, role: user.role, ip: req.ip }, 'session.revoked', 'user', user.id, { sessionId: id });
    });
    await notifySecurity(ctx, user.id, 'A session on your account was ended', 'One of your signed-in devices was signed out.');
    return reply.status(204).send();
  });

  /** Signs out every other device. The caller proves which session is theirs with its refresh token. */
  app.post('/me/sessions/revoke-others', limit, async (req) => {
    const user = requireUser(req);
    const { refreshToken } = z.object({ refreshToken: z.string().min(10).max(500) }).parse(req.body);
    const ended = await ctx.db.tx(async (sql) => {
      const mine = await sql.maybe<{ family_id: string }>(
        `SELECT family_id FROM refresh_tokens WHERE token_hash=$1 AND user_id=$2 AND revoked_at IS NULL AND expires_at > now()`,
        [sha256(refreshToken), user.id],
      );
      if (!mine) throw new AppError(400, 'SESSION_NOT_FOUND', 'Your current session could not be confirmed. Sign in again.');
      const rows = await sql.many<{ family_id: string }>(
        `UPDATE refresh_tokens SET revoked_at=now() WHERE user_id=$1 AND family_id <> $2 AND revoked_at IS NULL RETURNING family_id`,
        [user.id, mine.family_id],
      );
      const count = new Set(rows.map((r) => r.family_id)).size;
      await sql.exec(`UPDATE users SET token_version=token_version+1 WHERE id=$1`, [user.id]);
      await audit(sql, { id: user.id, role: user.role, ip: req.ip }, 'session.revoked_others', 'user', user.id, { ended: count });
      return count;
    });
    if (ended > 0) await notifySecurity(ctx, user.id, 'Other devices were signed out', `${ended} other signed-in device${ended === 1 ? ' was' : 's were'} signed out.`);
    return { ended };
  });

  /** Staff: recomputes the audit hash chain and reports the first broken row, if any. */
  app.get('/admin/audit-chain', async (req) => {
    const staff = requireStaff(req, 'audit.view');
    const status = await verifyAuditChain(ctx.db.sql);
    await audit(ctx.db.sql, { id: staff.id, role: staff.role, ip: req.ip }, 'audit.chain_checked', 'audit', null, { ok: status.ok, checked: status.checked });
    return status;
  });
}
