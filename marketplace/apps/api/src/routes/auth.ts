import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import {
  forgotPasswordSchema,
  loginSchema,
  otpVerifySchema,
  phoneSendSchema,
  signupDocuments,
  updatePhoneSchema,
  refreshSchema,
  registerSchema,
  resetPasswordSchema,
  type AuthSession,
} from '@cm/shared';
import { z } from 'zod';
import type { AppContext } from '../context';
import type { Sql } from '../db';
import { hashPassword, verifyPassword } from '../auth/password';
import { newOpaqueToken, newOtpCode, sha256 } from '../auth/tokens';
import { codeHash, isSealed, openSecret, sealSecret } from '../auth/secretbox';
import { matchTotpStep, newTotpSecret, otpauthUrl, verifyTotp } from '../auth/totp';
import { audit } from '../lib/audit';
import { track } from '../lib/analytics';
import { AppError, badRequest, unauthorized } from '../lib/errors';
import { meDTO } from '../services/profiles';
import { assertAcceptablePassword } from '../lib/password-policy';
import { describeDevice } from '../lib/device';
import { requirePassword } from '../lib/reauth';
import { sendMfaEnabledEmail, sendNewDeviceEmail, sendPasswordChangedEmail, sendPhoneChangedEmail } from '../services/security-mail';
import { recordAcceptance } from '../services/terms';
import { parse, requireUser } from '../server';

const OTP_TTL_MINUTES = 10;
const OTP_MAX_ATTEMPTS = 5;
const RESEND_COOLDOWN_SECONDS = 60;
const LOCKOUT_THRESHOLD = 8;
/** Codes per account, per purpose, per day. With 5 tries each this caps guessing at 25 a day. */
const CODES_PER_DAY = 5;

/**
 * `mfaVerifiedAt` is the time this session family last passed TOTP (null if never). The access
 * token carries mfa=true only while that is within ADMIN_MFA_SESSION_HOURS; a refresh copies the
 * original time forward, so it can keep but never create or extend an MFA session.
 */
export async function issueSession(ctx: AppContext, sql: Sql, userId: string, role: string, mfaVerifiedAt: Date | null, familyId: string = randomUUID(), ua?: string, ip?: string): Promise<AuthSession> {
  const mfa = !!mfaVerifiedAt && Date.now() - mfaVerifiedAt.getTime() < ctx.cfg.ADMIN_MFA_SESSION_HOURS * 3600_000;
  const { token_version: ver } = await sql.one<{ token_version: number }>(`SELECT token_version FROM users WHERE id=$1`, [userId]);
  const { token, expiresAt } = await ctx.tokens.signAccess({ sub: userId, role, mfa, ver });
  const refresh = newOpaqueToken();
  await sql.exec(
    `INSERT INTO refresh_tokens (user_id, token_hash, family_id, expires_at, user_agent, mfa_verified_at, ip) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
    [userId, sha256(refresh), familyId, new Date(Date.now() + ctx.cfg.REFRESH_TOKEN_TTL_DAYS * 86400_000), ua ?? null, mfa ? mfaVerifiedAt : null, ip ?? null],
  );
  return { accessToken: token, refreshToken: refresh, accessTokenExpiresAt: expiresAt.toISOString(), user: await meDTO(ctx, userId, sql) };
}

type CodePurpose = 'verify_email' | 'verify_phone' | 'reset_password';

/** Applies the resend cooldown and the daily limit, stores a hashed code and returns it. */
async function issueCode(ctx: AppContext, sql: Sql, userId: string, purpose: CodePurpose): Promise<string> {
  const recent = await sql.maybe<{ created_at: Date }>(
    `SELECT created_at FROM verification_codes WHERE user_id=$1 AND purpose=$2 ORDER BY created_at DESC LIMIT 1`,
    [userId, purpose],
  );
  if (recent && Date.now() - recent.created_at.getTime() < RESEND_COOLDOWN_SECONDS * 1000) {
    const wait = Math.ceil(RESEND_COOLDOWN_SECONDS - (Date.now() - recent.created_at.getTime()) / 1000);
    throw new AppError(429, 'RESEND_COOLDOWN', `Please wait ${wait} seconds before requesting another code`, undefined, { retryAfterSeconds: wait });
  }
  const today = await sql.one<{ n: number }>(
    `SELECT count(*)::int AS n FROM verification_codes WHERE user_id=$1 AND purpose=$2 AND created_at > now() - interval '1 day'`,
    [userId, purpose],
  );
  if (today.n >= CODES_PER_DAY) {
    throw new AppError(429, 'CODE_LIMIT', 'You have requested too many codes today. Try again tomorrow or contact support.');
  }
  const code = newOtpCode();
  await sql.exec(`UPDATE verification_codes SET consumed_at=now() WHERE user_id=$1 AND purpose=$2 AND consumed_at IS NULL`, [userId, purpose]);
  await sql.exec(
    `INSERT INTO verification_codes (user_id, purpose, code_hash, expires_at) VALUES ($1,$2,$3,$4)`,
    [userId, purpose, codeHash(ctx.cfg, `${userId}:${purpose}:${code}`), new Date(Date.now() + OTP_TTL_MINUTES * 60_000)],
  );
  return code;
}

async function sendCode(ctx: AppContext, sql: Sql, userId: string, email: string, purpose: 'verify_email' | 'reset_password') {
  const code = await issueCode(ctx, sql, userId, purpose);
  await ctx.email.send({
    to: email,
    template: purpose,
    subject: purpose === 'verify_email' ? 'Your verification code' : 'Reset your password',
    body: `Your code is ${code}. It expires in ${OTP_TTL_MINUTES} minutes.`,
  });
}

/** Sends a code to the account's own mobile number by SMS or WhatsApp. */
async function sendPhoneCode(ctx: AppContext, sql: Sql, userId: string, phone: string, channel: 'sms' | 'whatsapp') {
  if (!ctx.phone.channels.includes(channel)) throw badRequest(`Codes by ${channel === 'sms' ? 'text message' : 'WhatsApp'} are not available right now. Try the other option.`);
  const code = await issueCode(ctx, sql, userId, 'verify_phone');
  await ctx.phone.send({
    to: phone,
    channel,
    template: 'verify_phone',
    code,
    body: `Your verification code is ${code}. It expires in ${OTP_TTL_MINUTES} minutes. Never share this code.`,
  });
}

/**
 * Checks a one-time code. A wrong code increments the attempt counter, which must survive the
 * request, so the failure is RETURNED (not thrown) and the caller throws after its transaction
 * commits. Returns null when the code was valid and consumed.
 */
async function consumeCode(ctx: AppContext, sql: Sql, userId: string, purpose: CodePurpose, code: string): Promise<AppError | null> {
  const row = await sql.maybe<{ id: string; code_hash: string; attempts: number; expires_at: Date }>(
    `SELECT * FROM verification_codes WHERE user_id=$1 AND purpose=$2 AND consumed_at IS NULL ORDER BY created_at DESC LIMIT 1 FOR UPDATE`,
    [userId, purpose],
  );
  if (!row) return new AppError(400, 'CODE_INVALID', 'This code is invalid or has expired. Request a new code.');
  if (row.expires_at.getTime() < Date.now()) return new AppError(400, 'CODE_EXPIRED', 'This code has expired. Request a new code.');
  if (row.attempts >= OTP_MAX_ATTEMPTS) return new AppError(400, 'CODE_LOCKED', 'Too many incorrect attempts. Request a new code.');
  if (row.code_hash !== codeHash(ctx.cfg, `${userId}:${purpose}:${code}`)) {
    await sql.exec(`UPDATE verification_codes SET attempts=attempts+1 WHERE id=$1`, [row.id]);
    return new AppError(400, 'CODE_INVALID', 'That code is not correct. Check the code and try again.');
  }
  await sql.exec(`UPDATE verification_codes SET consumed_at=now() WHERE id=$1`, [row.id]);
  return null;
}

export async function authRoutes(app: FastifyInstance) {
  const ctx = app.ctx;
  const strict = { config: { rateLimit: { max: ctx.cfg.AUTH_RATE_LIMIT_MAX, timeWindow: '1 minute' } } };

  app.post('/auth/register', strict, async (req, reply) => {
    const input = parse(registerSchema, req.body);
    await assertAcceptablePassword(input.password, { email: input.email, fullName: input.fullName }, { breachCheck: ctx.cfg.PASSWORD_BREACH_CHECK });
    const session = await ctx.db.tx(async (sql) => {
      const exists = await sql.maybe(`SELECT 1 FROM users WHERE email=$1`, [input.email]);
      if (exists) {
        // Same shape of error regardless of which field; do not reveal more than necessary.
        throw new AppError(409, 'EMAIL_IN_USE', 'An account with this email already exists. Try signing in or resetting your password.', { email: 'Already registered' });
      }
      const user = await sql.one<{ id: string }>(
        `INSERT INTO users (email, password_hash, full_name, phone, role, marketing_consent, terms_accepted_at)
         VALUES ($1,$2,$3,$4,$5,$6,now()) RETURNING id`,
        [input.email, await hashPassword(input.password), input.fullName, `${input.phoneCountryCode}${input.phoneNumber}`, input.role, input.marketingConsent],
      );
      await recordAcceptance(sql, user.id, signupDocuments(input.role), 'signup', { ip: req.ip });
      await audit(sql, { id: user.id, role: input.role, ip: req.ip }, 'user.registered', 'user', user.id);
      await track(sql, ctx.cfg.ANALYTICS_HASH_SECRET, 'signup_completed', user.id, { role: input.role });
      await sendCode(ctx, sql, user.id, input.email, 'verify_email');
      return issueSession(ctx, sql, user.id, input.role, null, undefined, req.headers['user-agent'], req.ip);
    });
    return reply.status(201).send(session);
  });

  app.post('/auth/login', strict, async (req) => {
    const input = parse(loginSchema, req.body);
    let newDevice: { email: string; fullName: string; label: string } | null = null;
    const result = await ctx.db.tx(async (sql): Promise<AuthSession | 'bad_credentials' | 'bad_code'> => {
      const user = await sql.maybe<{ id: string; password_hash: string | null; role: string; status: string; failed_login_count: number; locked_until: Date | null; mfa_secret: string | null; mfa_enabled_at: Date | null; mfa_last_step: string | null }>(
        `SELECT * FROM users WHERE email=$1 FOR UPDATE`,
        [input.email],
      );
      // Failures are RETURNED (not thrown) so the failed-attempt counter is committed.
      const fail = async (kind: 'bad_credentials' | 'bad_code') => {
        if (user) {
          const n = user.failed_login_count + 1;
          await sql.exec(`UPDATE users SET failed_login_count=$2, locked_until=$3 WHERE id=$1`, [
            user.id,
            n,
            n >= LOCKOUT_THRESHOLD ? new Date(Date.now() + 15 * 60_000) : null,
          ]);
        }
        return kind;
      };
      // Always verify the password so a locked or unknown account takes the same time.
      const ok = await verifyPassword(input.password, user?.password_hash ?? null);
      // While locked, answer exactly as for a wrong password: the response must not reveal
      // that the account exists.
      if (user?.locked_until && user.locked_until.getTime() > Date.now()) return 'bad_credentials';
      if (!user || !ok) return fail('bad_credentials');
      if (user.status === 'suspended' || user.status === 'deleted') {
        throw new AppError(403, 'ACCOUNT_SUSPENDED', 'This account is suspended. Contact support for help.');
      }
      let mfa = false;
      const staff = user.role === 'admin' || user.role === 'support';
      if (staff && user.mfa_enabled_at && user.mfa_secret) {
        if (!input.totp) throw new AppError(401, 'MFA_CODE_REQUIRED', 'Enter the 6-digit code from your authenticator app');
        const secret = openSecret(ctx.cfg, user.mfa_secret);
        const step = secret ? matchTotpStep(secret, input.totp) : null;
        // Wrong codes count towards the lockout, and a code that was already used is refused.
        if (secret === null || step === null || (user.mfa_last_step !== null && step <= Number(user.mfa_last_step))) return fail('bad_code');
        await sql.exec(`UPDATE users SET mfa_last_step=$2 WHERE id=$1`, [user.id, step]);
        // Keys stored before encryption was introduced are encrypted on the first sign-in.
        if (!isSealed(user.mfa_secret)) await sql.exec(`UPDATE users SET mfa_secret=$2 WHERE id=$1`, [user.id, sealSecret(ctx.cfg, secret)]);
        mfa = true;
      }
      await sql.exec(`UPDATE users SET failed_login_count=0, locked_until=NULL WHERE id=$1`, [user.id]);
      if (staff) await audit(sql, { id: user.id, role: user.role, ip: req.ip }, 'admin.login', 'user', user.id, { mfa });
      // A device label this account has not signed in from before (only when it has signed in before).
      const ua = req.headers['user-agent'] ?? null;
      const seen = await sql.many<{ user_agent: string | null }>(`SELECT DISTINCT user_agent FROM refresh_tokens WHERE user_id=$1 LIMIT 200`, [user.id]);
      const label = describeDevice(ua);
      if (seen.length > 0 && !seen.some((r) => describeDevice(r.user_agent) === label)) {
        const who = await sql.one<{ email: string; full_name: string }>(`SELECT email, full_name FROM users WHERE id=$1`, [user.id]);
        newDevice = { email: who.email, fullName: who.full_name, label };
      }
      return issueSession(ctx, sql, user.id, user.role, mfa ? new Date() : null, undefined, req.headers['user-agent'], req.ip);
    });
    if (typeof result === 'object' && newDevice) {
      const nd: { email: string; fullName: string; label: string } = newDevice;
      await sendNewDeviceEmail(ctx, nd.email, nd.fullName, nd.label);
    }
    if (result === 'bad_code') throw new AppError(401, 'MFA_CODE_INVALID', 'That authenticator code is not correct. Wait for a new code and try again.');
    if (result === 'bad_credentials') {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'The email or password is not correct. After several failed attempts, sign-in pauses for 15 minutes.');
    }
    return result;
  });

  app.post('/auth/refresh', strict, async (req) => {
    const { refreshToken } = parse(refreshSchema, req.body);
    const expired = () => unauthorized('Your session has expired. Please sign in again.');
    const result = await ctx.db.tx(async (sql) => {
      const row = await sql.maybe<{ id: string; user_id: string; family_id: string; expires_at: Date; revoked_at: Date | null; mfa_verified_at: Date | null }>(
        `SELECT * FROM refresh_tokens WHERE token_hash=$1 FOR UPDATE`,
        [sha256(refreshToken)],
      );
      if (!row) throw unauthorized('Your session has expired. Please sign in again.');
      if (row.revoked_at) {
        // Reuse of a rotated token: revoke the whole family (possible theft).
        // Returned rather than thrown so the revocation commits.
        await sql.exec(`UPDATE refresh_tokens SET revoked_at=now() WHERE family_id=$1 AND revoked_at IS NULL`, [row.family_id]);
        return null;
      }
      if (row.expires_at.getTime() < Date.now()) throw unauthorized('Your session has expired. Please sign in again.');
      // Absolute lifetime (ASVS 7.3.2): rotation renews the idle window, but never past SESSION_MAX_DAYS since sign-in.
      const born = await sql.one<{ first_at: Date }>(`SELECT min(created_at) AS first_at FROM refresh_tokens WHERE family_id=$1`, [row.family_id]);
      if (Date.now() - born.first_at.getTime() > ctx.cfg.SESSION_MAX_DAYS * 86400_000) {
        await sql.exec(`UPDATE refresh_tokens SET revoked_at=now() WHERE family_id=$1 AND revoked_at IS NULL`, [row.family_id]);
        return null;
      }
      const user = await sql.one<{ role: string; status: string }>(`SELECT role, status FROM users WHERE id=$1`, [row.user_id]);
      if (user.status === 'suspended' || user.status === 'deleted') throw new AppError(403, 'ACCOUNT_SUSPENDED', 'This account is suspended.');
      // Refresh never upgrades to an MFA session: it only carries forward the original TOTP time.
      const session = await issueSession(ctx, sql, row.user_id, user.role, row.mfa_verified_at, row.family_id, req.headers['user-agent'], req.ip);
      await sql.exec(`UPDATE refresh_tokens SET revoked_at=now() WHERE id=$1`, [row.id]);
      return session;
    });
    if (!result) throw expired();
    return result;
  });

  app.post('/auth/logout', async (req, reply) => {
    const body = z.object({ refreshToken: z.string().max(500).optional(), pushToken: z.string().max(500).optional() }).parse(req.body ?? {});
    if (body.refreshToken) {
      const row = await ctx.db.sql.maybe<{ user_id: string }>(
        `UPDATE refresh_tokens SET revoked_at=now() WHERE token_hash=$1 AND revoked_at IS NULL RETURNING user_id`,
        [sha256(body.refreshToken)],
      );
      if (row) {
        // The access token that goes with this session stops working now, not in 15 minutes.
        // Other devices pick up a new one through their own refresh token.
        await ctx.db.sql.exec(`UPDATE users SET token_version=token_version+1 WHERE id=$1`, [row.user_id]);
        // This phone stops receiving the account's notifications.
        if (body.pushToken) await ctx.db.sql.exec(`DELETE FROM push_tokens WHERE user_id=$1 AND token=$2`, [row.user_id, body.pushToken]);
      }
    }
    return reply.status(204).send();
  });

  app.post('/auth/verify', strict, async (req) => {
    const user = requireUser(req);
    const input = parse(otpVerifySchema, req.body);
    const purpose: CodePurpose = input.channel === 'phone' ? 'verify_phone' : 'verify_email';
    const failure = await ctx.db.tx(async (sql) => {
      if (purpose === 'verify_phone') {
        const u = await sql.one<{ phone: string | null }>(`SELECT phone FROM users WHERE id=$1`, [user.id]);
        if (!u.phone) return badRequest('Add your mobile number first');
      }
      const err = await consumeCode(ctx, sql, user.id, purpose, input.code);
      if (err) return err;
      if (purpose === 'verify_phone') {
        const dup = await sql.maybe(
          `SELECT 1 FROM users o, users me WHERE me.id=$1 AND o.id <> me.id AND o.phone_verified_at IS NOT NULL AND o.phone_verified_number = me.phone`,
          [user.id],
        );
        if (dup) return new AppError(409, 'PHONE_IN_USE', 'This number is already verified on another account. Use a different number.');
        await sql.exec(`UPDATE users SET phone_verified_at=now(), phone_verified_number=phone WHERE id=$1`, [user.id]);
      } else {
        await sql.exec(`UPDATE users SET email_verified_at=COALESCE(email_verified_at, now()) WHERE id=$1`, [user.id]);
      }
      return null;
    });
    if (failure) throw failure;
    return meDTO(ctx, user.id);
  });

  /** Sends a verification code to the signed-in user's mobile number, by SMS or WhatsApp. */
  app.post('/auth/phone/send', strict, async (req) => {
    const user = requireUser(req);
    const { channel } = parse(phoneSendSchema, req.body ?? {});
    const row = await ctx.db.sql.one<{ phone: string | null; phone_verified_at: Date | null; phone_verified_number: string | null }>(
      `SELECT phone, phone_verified_at, phone_verified_number FROM users WHERE id=$1`,
      [user.id],
    );
    if (!row.phone) throw badRequest('Add your mobile number first');
    if (row.phone_verified_at && row.phone_verified_number === row.phone) return { sent: false, alreadyVerified: true };
    await ctx.db.tx((sql) => sendPhoneCode(ctx, sql, user.id, row.phone!, channel));
    return { sent: true, channel, cooldownSeconds: RESEND_COOLDOWN_SECONDS, phone: row.phone };
  });

  /** Changing the number clears its verification; the new number must be verified with a code. */
  app.put('/me/phone', strict, async (req) => {
    const user = requireUser(req);
    const input = parse(updatePhoneSchema, req.body);
    const phone = `${input.phoneCountryCode}${input.phoneNumber}`;
    // ASVS 5.0 7.5.1: replacing a number that was already verified needs the password again, so a stolen unlocked phone
    // cannot quietly point the account's codes somewhere else. A number that was never verified (sign-up typo) is free to fix.
    const current = await ctx.db.sql.one<{ phone: string | null; phone_verified_at: Date | null; phone_verified_number: string | null }>(
      `SELECT phone, phone_verified_at, phone_verified_number FROM users WHERE id=$1`,
      [user.id],
    );
    const replacingVerified = current.phone_verified_at !== null && current.phone_verified_number !== phone;
    if (replacingVerified) {
      if (!input.currentPassword) throw new AppError(400, 'PASSWORD_REQUIRED', 'Enter your password to change a verified mobile number.', { currentPassword: 'Required' });
      await requirePassword(ctx, user.id, input.currentPassword);
    }
    await ctx.db.tx(async (sql) => {
      const taken = await sql.maybe(`SELECT 1 FROM users WHERE phone=$1 AND phone_verified_at IS NOT NULL AND phone_verified_number=$1 AND id <> $2`, [phone, user.id]);
      if (taken) throw new AppError(409, 'PHONE_IN_USE', 'This number is already used by another account.', { phoneNumber: 'Already in use' });
      await sql.exec(
        `UPDATE users SET phone=$2, phone_verified_at=CASE WHEN phone_verified_number=$2 THEN phone_verified_at ELSE NULL END WHERE id=$1`,
        [user.id, phone],
      );
      await sql.exec(`UPDATE verification_codes SET consumed_at=now() WHERE user_id=$1 AND purpose='verify_phone' AND consumed_at IS NULL`, [user.id]);
      await audit(sql, { id: user.id, role: user.role, ip: req.ip }, 'user.phone_changed', 'user', user.id);
    });
    if (replacingVerified) await sendPhoneChangedEmail(ctx, user.email, user.fullName, phone);
    return meDTO(ctx, user.id);
  });

  app.post('/auth/verify/resend', strict, async (req) => {
    const user = requireUser(req);
    if (user.emailVerified) return { sent: false, alreadyVerified: true };
    await ctx.db.tx((sql) => sendCode(ctx, sql, user.id, user.email, 'verify_email'));
    return { sent: true, cooldownSeconds: RESEND_COOLDOWN_SECONDS };
  });

  app.post('/auth/password/forgot', strict, async (req) => {
    const { email } = parse(forgotPasswordSchema, req.body);
    const user = await ctx.db.sql.maybe<{ id: string }>(`SELECT id FROM users WHERE email=$1 AND status <> 'deleted'`, [email]);
    if (user) {
      await ctx.db.tx((sql) => sendCode(ctx, sql, user.id, email, 'reset_password')).catch(() => undefined);
    }
    // Identical response whether or not the email exists (spec §6.1 B3).
    return { message: 'If an account exists for this email, we sent a code to reset your password.' };
  });

  app.post('/auth/password/reset', strict, async (req) => {
    const input = parse(resetPasswordSchema, req.body);
    const user = await ctx.db.sql.maybe<{ id: string; full_name: string }>(`SELECT id, full_name FROM users WHERE email=$1`, [input.email]);
    if (!user) throw new AppError(400, 'CODE_INVALID', 'This code is invalid or has expired. Request a new code.');
    await assertAcceptablePassword(input.password, { email: input.email, fullName: user.full_name }, { breachCheck: ctx.cfg.PASSWORD_BREACH_CHECK });
    const failure = await ctx.db.tx(async (sql) => {
      const err = await consumeCode(ctx, sql, user.id, 'reset_password', input.code);
      if (err) return err;
      await sql.exec(`UPDATE users SET password_hash=$2, failed_login_count=0, locked_until=NULL, token_version=token_version+1 WHERE id=$1`, [user.id, await hashPassword(input.password)]);
      await sql.exec(`UPDATE refresh_tokens SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL`, [user.id]);
      await audit(sql, { id: user.id, role: 'user', ip: req.ip }, 'user.password_reset', 'user', user.id);
      return null;
    });
    if (failure) throw failure;
    await sendPasswordChangedEmail(ctx, input.email, user.full_name, 'reset');
    return { message: 'Your password was reset. Sign in with your new password.' };
  });

  // ---- Admin MFA enrolment (TOTP) ----
  app.post('/auth/mfa/setup', strict, async (req) => {
    const user = requireUser(req);
    if (user.role !== 'admin' && user.role !== 'support') throw new AppError(403, 'FORBIDDEN', 'MFA enrolment is for staff accounts');
    // ASVS 7.5.1 / NIST SP 800-63B-4: adding an authenticator needs a fresh password check.
    const { currentPassword } = z.object({ currentPassword: z.string().min(1).max(256) }).parse(req.body ?? {});
    const row = await ctx.db.sql.one<{ mfa_enabled_at: Date | null }>(`SELECT mfa_enabled_at FROM users WHERE id=$1`, [user.id]);
    if (row.mfa_enabled_at) throw new AppError(409, 'MFA_ALREADY_ENABLED', 'MFA is already enabled for this account');
    await requirePassword(ctx, user.id, currentPassword);
    const secret = newTotpSecret();
    await ctx.db.sql.exec(`UPDATE users SET mfa_secret=$2 WHERE id=$1`, [user.id, sealSecret(ctx.cfg, secret)]);
    return { secret, otpauthUrl: otpauthUrl(secret, user.email) };
  });

  app.post('/auth/mfa/enable', strict, async (req) => {
    const user = requireUser(req);
    const { code } = z.object({ code: z.string().regex(/^\d{6}$/) }).parse(req.body);
    const session = await ctx.db.tx(async (sql) => {
      const row = await sql.one<{ mfa_secret: string | null; mfa_enabled_at: Date | null }>(`SELECT mfa_secret, mfa_enabled_at FROM users WHERE id=$1 FOR UPDATE`, [user.id]);
      if (!row.mfa_secret || row.mfa_enabled_at) throw new AppError(409, 'MFA_NOT_PENDING', 'Start MFA setup first');
      if (!verifyTotp(openSecret(ctx.cfg, row.mfa_secret) ?? '', code)) throw new AppError(400, 'MFA_CODE_INVALID', 'That authenticator code is not correct');
      await sql.exec(`UPDATE users SET mfa_enabled_at=now() WHERE id=$1`, [user.id]);
      await audit(sql, { id: user.id, role: user.role, ip: req.ip }, 'admin.mfa_enabled', 'user', user.id);
      return issueSession(ctx, sql, user.id, user.role, new Date(), undefined, req.headers['user-agent'], req.ip);
    });
    // Tell the account owner by email (NIST SP 800-63B-4: notify when an authenticator is added). Best effort.
    await sendMfaEnabledEmail(ctx, user.email, user.fullName);
    return session;
  });

  app.get('/me', async (req) => meDTO(ctx, requireUser(req).id));
}
