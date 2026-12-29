import type { FastifyInstance } from 'fastify';
import { changePasswordSchema, sessionListSchema, sessionRevokeOthersSchema, sessionRevokeSchema, type AuthSession, type SessionDTO } from '@cm/shared';
import { z } from 'zod';
import { hashPassword, verifyPassword } from '../auth/password';
import { sha256 } from '../auth/tokens';
import { audit } from '../lib/audit';
import { assertAcceptablePassword } from '../lib/password-policy';
import { AppError, notFound } from '../lib/errors';
import { parse, requireUser } from '../server';
import { sendPasswordChangedEmail } from '../services/security-mail';
import { describeDevice } from '../lib/device';
import { issueSession } from './auth';

const LOCKOUT_THRESHOLD = 8;

export { describeDevice };

/**
 * Re-checks the signed-in person's password. A wrong guess is counted like a failed sign-in and committed on its own,
 * so it survives the error, and repeated guesses lock the account for 15 minutes. Accounts with no password are let through.
 */
async function requirePassword(ctx: FastifyInstance['ctx'], userId: string, password: string): Promise<void> {
  const result = await ctx.db.tx(async (sql): Promise<'ok' | 'wrong' | 'locked'> => {
    const row = await sql.one<{ password_hash: string | null; failed_login_count: number; locked_until: Date | null }>(
      `SELECT password_hash, failed_login_count, locked_until FROM users WHERE id=$1 FOR UPDATE`,
      [userId],
    );
    if (row.locked_until && row.locked_until.getTime() > Date.now()) return 'locked';
    if (!row.password_hash) return 'ok';
    if (await verifyPassword(password, row.password_hash)) return 'ok';
    const n = row.failed_login_count + 1;
    await sql.exec(`UPDATE users SET failed_login_count=$2, locked_until=$3 WHERE id=$1`, [userId, n, n >= LOCKOUT_THRESHOLD ? new Date(Date.now() + 15 * 60_000) : null]);
    return 'wrong';
  });
  if (result === 'locked') throw new AppError(429, 'ACCOUNT_LOCKED', 'Too many incorrect attempts. Try again in 15 minutes.');
  if (result === 'wrong') throw new AppError(400, 'CURRENT_PASSWORD_INVALID', 'Your current password is not correct.');
}

/** Active sessions and change of password for the signed-in user. */
export async function sessionRoutes(app: FastifyInstance) {
  const ctx = app.ctx;
  const strict = { config: { rateLimit: { max: ctx.cfg.AUTH_RATE_LIMIT_MAX, timeWindow: '1 minute' } } };

  // POST (not GET) so the refresh token that marks "this device" never sits in a URL or a log.
  app.post('/me/sessions/list', async (req): Promise<SessionDTO[]> => {
    const user = requireUser(req);
    const { refreshToken } = parse(sessionListSchema, req.body ?? {});
    const rows = await ctx.db.sql.many<{ family_id: string; user_agent: string | null; created_at: Date; first_at: Date; token_hash: string }>(
      `SELECT t.family_id, t.user_agent, t.created_at, t.token_hash,
              (SELECT min(created_at) FROM refresh_tokens f WHERE f.family_id=t.family_id) AS first_at
         FROM refresh_tokens t
        WHERE t.user_id=$1 AND t.revoked_at IS NULL AND t.expires_at > now()
        ORDER BY t.created_at DESC`,
      [user.id],
    );
    const mine = refreshToken ? sha256(refreshToken) : null;
    return rows.map((r) => ({
      id: r.family_id,
      device: describeDevice(r.user_agent),
      signedInAt: r.first_at.toISOString(),
      lastActiveAt: r.created_at.toISOString(),
      current: mine !== null && r.token_hash === mine,
    }));
  });

  // Sign one device out. Access tokens are versioned per account, so this also ends the access
  // token on every device for up to one refresh; the others pick up a new one on their own.
  app.post('/me/sessions/:id/revoke', strict, async (req, reply) => {
    const user = requireUser(req);
    const { id } = parse(z.object({ id: z.string().uuid() }), req.params);
    const { currentPassword } = parse(sessionRevokeSchema, req.body ?? {});
    await requirePassword(ctx, user.id, currentPassword);
    const done = await ctx.db.tx(async (sql) => {
      const n = await sql.exec(`UPDATE refresh_tokens SET revoked_at=now() WHERE family_id=$1 AND user_id=$2 AND revoked_at IS NULL`, [id, user.id]);
      if (n === 0) return false;
      await sql.exec(`UPDATE users SET token_version=token_version+1 WHERE id=$1`, [user.id]);
      await audit(sql, { id: user.id, role: user.role, ip: req.ip }, 'user.session_revoked', 'user', user.id);
      return true;
    });
    if (!done) throw notFound('Session not found');
    return reply.status(204).send();
  });

  // Sign out everywhere except this device.
  app.post('/me/sessions/revoke-others', strict, async (req) => {
    const user = requireUser(req);
    const { refreshToken, currentPassword } = parse(sessionRevokeOthersSchema, req.body);
    await requirePassword(ctx, user.id, currentPassword);
    return ctx.db.tx(async (sql) => {
      const own = await sql.maybe<{ family_id: string; mfa_verified_at: Date | null }>(
        `SELECT family_id, mfa_verified_at FROM refresh_tokens WHERE token_hash=$1 AND user_id=$2 AND revoked_at IS NULL AND expires_at > now()`,
        [sha256(refreshToken), user.id],
      );
      if (!own) throw new AppError(400, 'SESSION_UNKNOWN', 'This device could not be identified. Sign in again.');
      const n = await sql.exec(`UPDATE refresh_tokens SET revoked_at=now() WHERE user_id=$1 AND family_id<>$2 AND revoked_at IS NULL`, [user.id, own.family_id]);
      await sql.exec(`UPDATE users SET token_version=token_version+1 WHERE id=$1`, [user.id]);
      await audit(sql, { id: user.id, role: user.role, ip: req.ip }, 'user.sessions_revoked_others', 'user', user.id, { count: n });
      // This device gets a fresh access token under the new account version.
      const session: AuthSession = await issueSession(ctx, sql, user.id, user.role, own.mfa_verified_at, own.family_id, req.headers['user-agent']);
      await sql.exec(`UPDATE refresh_tokens SET revoked_at=now() WHERE token_hash=$1`, [sha256(refreshToken)]);
      return { revoked: n, session };
    });
  });

  app.post('/me/password', strict, async (req) => {
    const user = requireUser(req);
    const input = parse(changePasswordSchema, req.body);
    await assertAcceptablePassword(input.password, { email: user.email, fullName: user.fullName }, { breachCheck: ctx.cfg.PASSWORD_BREACH_CHECK });
    const outcome = await ctx.db.tx(async (sql): Promise<AuthSession | 'wrong_password' | 'locked'> => {
      const row = await sql.one<{ password_hash: string | null; failed_login_count: number; locked_until: Date | null }>(
        `SELECT password_hash, failed_login_count, locked_until FROM users WHERE id=$1 FOR UPDATE`,
        [user.id],
      );
      if (row.locked_until && row.locked_until.getTime() > Date.now()) return 'locked';
      const ok = await verifyPassword(input.currentPassword, row.password_hash);
      if (!ok) {
        // Counted like a failed sign-in and committed, so guessing the current password is limited.
        const n = row.failed_login_count + 1;
        await sql.exec(`UPDATE users SET failed_login_count=$2, locked_until=$3 WHERE id=$1`, [user.id, n, n >= LOCKOUT_THRESHOLD ? new Date(Date.now() + 15 * 60_000) : null]);
        return 'wrong_password';
      }
      const own = input.refreshToken
        ? await sql.maybe<{ family_id: string; mfa_verified_at: Date | null }>(
            `SELECT family_id, mfa_verified_at FROM refresh_tokens WHERE token_hash=$1 AND user_id=$2 AND revoked_at IS NULL AND expires_at > now()`,
            [sha256(input.refreshToken), user.id],
          )
        : null;
      await sql.exec(`UPDATE users SET password_hash=$2, failed_login_count=0, locked_until=NULL, token_version=token_version+1 WHERE id=$1`, [user.id, await hashPassword(input.password)]);
      // Every device is signed out, this one included; this one is signed straight back in below.
      await sql.exec(`UPDATE refresh_tokens SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL`, [user.id]);
      await audit(sql, { id: user.id, role: user.role, ip: req.ip }, 'user.password_changed', 'user', user.id);
      return issueSession(ctx, sql, user.id, user.role, own?.mfa_verified_at ?? null, undefined, req.headers['user-agent'], req.ip);
    });
    if (outcome === 'locked') throw new AppError(429, 'ACCOUNT_LOCKED', 'Too many incorrect attempts. Try again in 15 minutes.');
    if (outcome === 'wrong_password') throw new AppError(400, 'CURRENT_PASSWORD_INVALID', 'Your current password is not correct.');
    // Tell the account owner by email. Best effort: a mail failure must never undo the change.
    await sendPasswordChangedEmail(ctx, user.email, user.fullName, 'changed');
    return outcome;
  });
}

