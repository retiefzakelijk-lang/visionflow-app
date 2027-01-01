import type { AppContext, AuthUser } from '../context';
import { audit } from '../lib/audit';
import { AppError } from '../lib/errors';
import { verifyPassword } from '../auth/password';
import { sendAccountDeletedEmail, sendDataExportEmail } from './security-mail';

/** Deal states in which no money or work is still open for either side. */
const FINISHED_DEAL_STATUSES = ['draft', 'completed', 'cancelled', 'expired', 'refunded'];

export type DeleteAccountInput = { password?: string; confirm: string };

/**
 * Self service account deletion. Personal details are erased or anonymised right away. Records the
 * law requires us to keep (payments, ledger, deal history, audit log, verification results) stay,
 * attached to an account that no longer has a name, email or sign in. Refused while money or work is open.
 */
export async function deleteAccount(ctx: AppContext, user: AuthUser, ip: string | undefined, input: DeleteAccountInput): Promise<void> {
  if (user.role !== 'business' && user.role !== 'creator') {
    throw new AppError(403, 'STAFF_ACCOUNT', 'Staff accounts are closed by an administrator.');
  }
  if (input.confirm !== 'DELETE') throw new AppError(400, 'CONFIRM_REQUIRED', 'Type DELETE to confirm.');

  const row = await ctx.db.sql.one<{ password_hash: string | null; status: string }>(
    `SELECT password_hash, status FROM users WHERE id=$1`,
    [user.id],
  );
  if (row.status === 'deleted') throw new AppError(409, 'ALREADY_DELETED', 'This account is already deleted.');
  if (row.password_hash) {
    const ok = await verifyPassword(input.password ?? '', row.password_hash);
    if (!ok) throw new AppError(403, 'PASSWORD_INVALID', 'The password is not correct.');
  }

  const own = await ctx.db.sql.one<{ business_id: string | null; creator_id: string | null }>(
    `SELECT (SELECT id FROM business_profiles WHERE owner_user_id=$1) AS business_id,
            (SELECT id FROM creator_profiles WHERE user_id=$1) AS creator_id`,
    [user.id],
  );
  const profileIds = [own.business_id, own.creator_id].filter((x): x is string => !!x);
  if (profileIds.length) {
    const open = await ctx.db.sql.maybe(
      `SELECT 1 FROM deals WHERE (business_id = ANY($1::uuid[]) OR creator_id = ANY($1::uuid[]))
          AND status <> ALL($2::text[]) LIMIT 1`,
      [profileIds, FINISHED_DEAL_STATUSES],
    );
    const openPayout = own.creator_id
      ? await ctx.db.sql.maybe(`SELECT 1 FROM payouts WHERE creator_id=$1 AND status IN ('pending','processing') LIMIT 1`, [own.creator_id])
      : null;
    if (open || openPayout) {
      throw new AppError(409, 'ACCOUNT_HAS_OPEN_WORK', 'You still have deals or payouts in progress. Finish or cancel them first, then delete your account.');
    }
  }

  const docs = await ctx.db.sql.many<{ upload_id: string; storage_key: string }>(
    `SELECT u.id AS upload_id, u.storage_key FROM verification_documents d JOIN uploads u ON u.id=d.upload_id
      WHERE d.user_id=$1 AND d.kind IN ('identity','signatory_id') AND u.status='uploaded'`,
    [user.id],
  );

  await ctx.db.tx(async (sql) => {
    await sql.exec(
      `UPDATE users SET email = 'deleted-' || id || '@deleted.invalid', full_name='Deleted user', phone=NULL,
              password_hash=NULL, auth_provider_id=NULL, mfa_secret=NULL, mfa_enabled_at=NULL, marketing_consent=false,
              status='deleted', deletion_requested_at=COALESCE(deletion_requested_at, now()), token_version=token_version+1
        WHERE id=$1`,
      [user.id],
    );
    await sql.exec(`DELETE FROM refresh_tokens WHERE user_id=$1`, [user.id]);
    await sql.exec(`DELETE FROM push_tokens WHERE user_id=$1`, [user.id]);
    await sql.exec(`DELETE FROM verification_codes WHERE user_id=$1`, [user.id]);
    await sql.exec(`DELETE FROM assistant_messages WHERE user_id=$1`, [user.id]);
    await sql.exec(`DELETE FROM notification_preferences WHERE user_id=$1`, [user.id]);
    if (own.business_id) {
      await sql.exec(
        `UPDATE business_profiles SET business_name='Deleted business', description=NULL, website_url=NULL, instagram_handle=NULL,
                tiktok_handle=NULL, business_email=NULL, business_phone=NULL, logo_upload_id=NULL, marketing_goal=NULL,
                legal_name=NULL, signatory_name=NULL, status='suspended', review_note='Account deleted by the owner'
          WHERE id=$1`,
        [own.business_id],
      );
    }
    if (own.creator_id) {
      await sql.exec(`DELETE FROM social_accounts WHERE creator_id=$1`, [own.creator_id]);
      await sql.exec(
        `UPDATE creator_profiles SET display_name='Deleted creator', legal_name=NULL, bio=NULL, avatar_upload_id=NULL,
                date_of_birth=NULL, available_for_work=false, profile_status='suspended', review_note='Account deleted by the owner'
          WHERE id=$1`,
        [own.creator_id],
      );
    }
    for (const d of docs) {
      await sql.exec(`UPDATE uploads SET status='deleted', deleted_at=now() WHERE id=$1`, [d.upload_id]);
    }
    await audit(sql, { id: user.id, role: user.role, ip }, 'user.deleted', 'user', user.id);
  });
  for (const d of docs) await ctx.storage.remove(d.storage_key);
  // Sent to the address the account had before it was erased (held only in this request, never stored again).
  await sendAccountDeletedEmail(ctx, user.email, user.fullName);
}

export type DataExportInput = { password?: string };

/**
 * Self service copy of the person's own data (UAE PDPL right of access and portability).
 * Explicit column lists only, so a secret column added later can never leak into the file. Holds the
 * person's own records: no other user's details, no password hash, MFA secret or token, no ID images.
 * Needs the password again (a stolen session must not be able to take the whole file).
 */
export async function exportAccountData(ctx: AppContext, user: AuthUser, ip: string | undefined, input: DataExportInput) {
  const row = await ctx.db.sql.one<{ password_hash: string | null; status: string }>(
    `SELECT password_hash, status FROM users WHERE id=$1`,
    [user.id],
  );
  if (row.status === 'deleted') throw new AppError(409, 'ALREADY_DELETED', 'This account is already deleted.');
  if (row.password_hash) {
    const ok = await verifyPassword(input.password ?? '', row.password_hash);
    if (!ok) throw new AppError(403, 'PASSWORD_INVALID', 'The password is not correct.');
  }
  const s = ctx.db.sql;
  const account = await s.one(
    `SELECT id, email, full_name, phone, role, status, email_verified_at, phone_verified_at, marketing_consent,
            terms_accepted_at, mfa_enabled_at IS NOT NULL AS mfa_enabled, created_at
       FROM users WHERE id=$1`,
    [user.id],
  );
  const business = await s.maybe(
    `SELECT id, business_name, business_type, description, website_url, instagram_handle, tiktok_handle, emirate, city, area,
            business_email, business_phone, trade_licence_number, status, verification_status, marketing_goal, created_at
       FROM business_profiles WHERE owner_user_id=$1`,
    [user.id],
  );
  const creator = await s.maybe(
    `SELECT id, display_name, legal_name, bio, emirate, city, languages, available_for_work, profile_status, permit_status, created_at
       FROM creator_profiles WHERE user_id=$1`,
    [user.id],
  );
  const profileIds = [(business as { id?: string } | null)?.id, (creator as { id?: string } | null)?.id].filter((x): x is string => !!x);
  const deals = profileIds.length
    ? await s.many(
        `SELECT reference, status, delivery_mode, agreed_price, agreed_at, funded_at, completed_at, created_at
           FROM deals WHERE business_id = ANY($1::uuid[]) OR creator_id = ANY($1::uuid[]) ORDER BY created_at`,
        [profileIds],
      )
    : [];
  const social = creator
    ? await s.many(`SELECT platform, handle, profile_url, created_at FROM social_accounts WHERE creator_id=$1`, [(creator as { id: string }).id])
    : [];
  const messages = await s.many(`SELECT conversation_id, kind, body, created_at FROM messages WHERE sender_user_id=$1 ORDER BY created_at`, [user.id]);
  const terms = await s.many(`SELECT document, version, context, accepted_at FROM terms_acceptances WHERE user_id=$1 ORDER BY accepted_at`, [user.id]);
  const tickets = await s.many(`SELECT reference, subject, category, status, created_at FROM support_tickets WHERE requester_user_id=$1 ORDER BY created_at`, [user.id]);
  const prefs = await s.maybe(`SELECT push, email FROM notification_preferences WHERE user_id=$1`, [user.id]);
  const assistant = await s.many(`SELECT role, content, created_at FROM assistant_messages WHERE user_id=$1 ORDER BY created_at`, [user.id]);

  await audit(s, { id: user.id, role: user.role, ip }, 'user.data_exported', 'user', user.id);
  await sendDataExportEmail(ctx, user.email, user.fullName);
  return {
    generatedAt: new Date().toISOString(),
    note: 'A copy of the personal data this account holds about you. Payment, ledger and audit records we must keep by law, and ID document images, are not in this file; contact support to ask about them.',
    account, business, creator, socialAccounts: social, deals, messages, termsAcceptances: terms, supportTickets: tickets,
    notificationPreferences: prefs, assistantMessages: assistant,
  };
}
