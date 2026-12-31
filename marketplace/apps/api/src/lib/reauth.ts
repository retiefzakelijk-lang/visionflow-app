import type { FastifyInstance } from 'fastify';
import { verifyPassword } from '../auth/password';
import { AppError } from './errors';

const LOCKOUT_THRESHOLD = 8;

/**
 * Re-checks the signed-in person's password. A wrong guess is counted like a failed sign-in and committed on its own,
 * so it survives the error, and repeated guesses lock the account for 15 minutes. Accounts with no password are let through.
 */
export async function requirePassword(ctx: FastifyInstance['ctx'], userId: string, password: string): Promise<void> {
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
