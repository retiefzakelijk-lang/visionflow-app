import {
  ageOn,
  type BusinessLegalInput,
  type CreatorLegalInput,
  type LegalDocumentKind,
  type LegalProfileDTO,
  type LegalRequirement,
  type LegalStatus,
  type UaePassLinkDTO,
} from '@cm/shared';
import type { AppContext, AuthUser } from '../context';
import type { Sql } from '../db';
import { audit } from '../lib/audit';
import { decideIdentity } from '../providers/identity-check';
import { compareLicence, decideLicence, type AutoDecision } from '../providers/licence-check';
import { compareDocument } from '../providers/licence-reader';
import { AppError, badRequest, conflict } from '../lib/errors';
import { iso } from '../lib/format';
import { notify } from './notifications';
import { getSetting } from './settings';
import { assertOwnedUploads } from './uploads';

/**
 * Legal details collected at sign-up and reviewed by staff.
 * Nothing here is "verified" by self-submission: only a staff decision sets a verified status.
 * Which checks block payments and payouts is decided by the `compliance` platform setting.
 */

const LEGAL_KINDS: LegalDocumentKind[] = ['trade_licence', 'signatory_id', 'vat_certificate', 'identity', 'freelance_licence'];

const day = (d: Date | string | null): string | null => (d ? (typeof d === 'string' ? d.slice(0, 10) : d.toISOString().slice(0, 10)) : null);
const expired = (d: Date | string | null): boolean => !!d && day(d)! < new Date().toISOString().slice(0, 10);

async function uaePassLink(ctx: AppContext, sql: Sql, userId: string): Promise<UaePassLinkDTO> {
  const u = await sql.one<{ uaepass_uuid: string | null; uaepass_user_type: 'SOP1' | 'SOP2' | 'SOP3' | null }>(
    `SELECT uaepass_uuid, uaepass_user_type FROM users WHERE id=$1`,
    [userId],
  );
  return {
    available: ctx.uaePass.available,
    environment: ctx.uaePass.environment,
    linked: !!u.uaepass_uuid,
    level: u.uaepass_user_type,
    verified: u.uaepass_user_type === 'SOP2' || u.uaepass_user_type === 'SOP3',
  };
}

/** Latest document of each kind for a user. */
async function latestDocuments(sql: Sql, userId: string) {
  return sql.many<{ id: string; kind: LegalDocumentKind; status: 'pending' | 'accepted' | 'rejected'; upload_id: string; created_at: Date }>(
    `SELECT DISTINCT ON (kind) id, kind, status, upload_id, created_at FROM verification_documents
      WHERE user_id=$1 AND kind = ANY($2::text[]) ORDER BY kind, created_at DESC`,
    [userId, LEGAL_KINDS],
  );
}

interface BusinessLegalRow {
  id: string; legal_name: string | null; trade_licence_number: string | null; licence_authority: string | null; licence_expires_on: Date | string | null;
  signatory_name: string | null; signatory_role: string | null; trn: string | null; verification_status: string; review_note: string | null; legal_submitted_at: Date | null;
}
interface CreatorLegalRow {
  id: string; legal_name: string | null; date_of_birth: Date | string | null; residency: 'resident' | 'visitor' | null; id_type: 'emirates_id' | 'passport' | 'uae_pass' | null;
  licence_number: string | null; licence_authority: string | null; licence_expires_on: Date | string | null; trn: string | null;
  identity_status: LegalStatus; identity_review_note: string | null; legal_submitted_at: Date | null; permit_status: string;
}

export async function legalProfile(ctx: AppContext, sql: Sql, user: Pick<AuthUser, 'id' | 'role'>): Promise<LegalProfileDTO> {
  const compliance = await getSetting(sql, 'compliance');
  const docs = await latestDocuments(sql, user.id);
  const has = (k: LegalDocumentKind) => docs.some((d) => d.kind === k);
  const uaePass = await uaePassLink(ctx, sql, user.id);
  const documents = docs.map((d) => ({ kind: d.kind, status: d.status, uploadedAt: iso(d.created_at)! }));

  if (user.role === 'business') {
    const b = await sql.maybe<BusinessLegalRow>(`SELECT * FROM business_profiles WHERE owner_user_id=$1`, [user.id]);
    const status: LegalStatus = !b?.legal_submitted_at ? 'not_submitted' : b.verification_status === 'verified' ? 'verified' : b.verification_status === 'rejected' ? 'rejected' : 'pending';
    const licenceExpired = expired(b?.licence_expires_on ?? null);
    const requirements: LegalRequirement[] = [
      { key: 'licence_details', label: 'Trade licence number, issuing authority and expiry date', why: 'Shows the business is licensed to trade in the UAE.', required: true, done: !!(b?.trade_licence_number && b.licence_authority && b.licence_expires_on) && !licenceExpired },
      { key: 'licence_copy', label: 'Copy of the trade licence', why: 'Our team checks the details against the licence.', required: true, done: has('trade_licence') },
      { key: 'signatory', label: 'Authorised signatory name', why: 'The person allowed to agree deals for the business.', required: true, done: !!b?.signatory_name },
      { key: 'signatory_id', label: 'Signatory Emirates ID or passport', why: 'Confirms the person signing up can act for the business.', required: false, done: has('signatory_id') || uaePass.verified },
      { key: 'trn', label: 'Tax Registration Number (TRN) and VAT certificate', why: 'Only if the business is registered for VAT. Used on invoices.', required: false, done: !!b?.trn },
    ];
    const blocks: string[] = [];
    if (compliance.requireBusinessVerificationToPay && (status !== 'verified' || licenceExpired)) {
      blocks.push(licenceExpired ? 'Your trade licence has expired. Update it before paying for a deal.' : 'You can browse creators and send offers. Paying for a deal opens once our team has verified your trade licence.');
    }
    return {
      role: 'business', status, reviewNote: status === 'rejected' || status === 'pending' ? b?.review_note ?? null : null, submittedAt: iso(b?.legal_submitted_at ?? null), blocks, requirements, documents, uaePass, idCheckAvailable: false,
      business: {
        legalName: b?.legal_name ?? null, tradeLicenceNumber: b?.trade_licence_number ?? null, licenceAuthority: b?.licence_authority ?? null,
        licenceExpiresOn: day(b?.licence_expires_on ?? null), licenceExpired, signatoryName: b?.signatory_name ?? null, signatoryRole: b?.signatory_role ?? null, trn: b?.trn ?? null,
      },
      creator: null,
    };
  }

  const c = await sql.maybe<CreatorLegalRow>(`SELECT * FROM creator_profiles WHERE user_id=$1`, [user.id]);
  const status: LegalStatus = c?.identity_status ?? 'not_submitted';
  const requirements: LegalRequirement[] = [
    { key: 'identity', label: 'Legal name, date of birth and proof of identity', why: `Creators must be ${compliance.minimumCreatorAge} or older, and payouts go to the person named on the ID.`, required: true, done: !!(c?.legal_name && c.date_of_birth) && (has('identity') || uaePass.verified) },
    { key: 'permit', label: 'Advertiser permit', why: 'UAE rules require a permit to post advertising on social media.', required: compliance.requirePermitForActivation, done: c?.permit_status === 'verified' || c?.permit_status === 'pending' },
    { key: 'licence', label: 'Trade licence or freelance permit', why: 'Needed to apply for the advertiser permit, and asked for by some payment partners.', required: false, done: !!c?.licence_number && has('freelance_licence') },
    { key: 'trn', label: 'Tax Registration Number (TRN)', why: 'Only if you are registered for VAT.', required: false, done: !!c?.trn },
  ];
  const blocks: string[] = [];
  if (compliance.requireCreatorIdentityForPayout && status !== 'verified') {
    blocks.push('You can accept deals and submit work. Cashing out opens once our team has verified your identity.');
  }
  return {
    role: 'creator', status, reviewNote: status === 'rejected' ? c?.identity_review_note ?? null : null, submittedAt: iso(c?.legal_submitted_at ?? null), blocks, requirements, documents, uaePass, idCheckAvailable: !!ctx.didit && user.role === 'creator',
    business: null,
    creator: {
      legalName: c?.legal_name ?? null, dateOfBirth: day(c?.date_of_birth ?? null), residency: c?.residency ?? null, idType: c?.id_type ?? null,
      licenceNumber: c?.licence_number ?? null, licenceAuthority: c?.licence_authority ?? null, licenceExpiresOn: day(c?.licence_expires_on ?? null), trn: c?.trn ?? null,
      permitStatus: c?.permit_status ?? 'not_submitted',
    },
  };
}

async function addDocument(sql: Sql, userId: string, kind: LegalDocumentKind, uploadId: string | null | undefined) {
  if (!uploadId) return;
  await assertOwnedUploads(sql, [uploadId], userId, ['verification_document']);
  const same = await sql.maybe(`SELECT 1 FROM verification_documents WHERE user_id=$1 AND kind=$2 AND upload_id=$3`, [userId, kind, uploadId]);
  if (!same) await sql.exec(`INSERT INTO verification_documents (user_id, kind, upload_id) VALUES ($1,$2,$3)`, [userId, kind, uploadId]);
}

export async function submitBusinessLegal(sql: Sql, user: AuthUser, input: BusinessLegalInput): Promise<void> {
  if (!user.businessId) throw conflict('PROFILE_REQUIRED', 'Complete your business details first');
  if (expired(input.licenceExpiresOn)) throw badRequest('This trade licence has expired', { licenceExpiresOn: 'Enter a licence that is still valid' });
  if (input.trn && !input.vatCertificateUploadId) {
    const existing = await sql.maybe(`SELECT 1 FROM verification_documents WHERE user_id=$1 AND kind='vat_certificate'`, [user.id]);
    if (!existing) throw badRequest('Add your VAT certificate', { vatCertificateUploadId: 'Required when you enter a TRN' });
  }
  await addDocument(sql, user.id, 'trade_licence', input.licenceUploadId);
  await addDocument(sql, user.id, 'signatory_id', input.signatoryIdUploadId);
  await addDocument(sql, user.id, 'vat_certificate', input.vatCertificateUploadId);
  // Any change sends the business back to staff review; a previous "verified" does not carry over.
  await sql.exec(
    `UPDATE business_profiles SET legal_name=$2, trade_licence_number=$3, licence_authority=$4, licence_expires_on=$5, signatory_name=$6, signatory_role=$7, trn=$8,
       legal_submitted_at=now(), verification_status='pending', review_note=NULL,
       status=CASE WHEN status IN ('incomplete','restricted') THEN 'pending_review' ELSE status END
     WHERE id=$1`,
    [user.businessId, input.legalName, input.tradeLicenceNumber, input.licenceAuthority, input.licenceExpiresOn, input.signatoryName, input.signatoryRole ?? null, input.trn ?? null],
  );
}

export async function submitCreatorLegal(ctx: AppContext, sql: Sql, user: AuthUser, input: CreatorLegalInput): Promise<void> {
  if (!user.creatorId) throw conflict('PROFILE_REQUIRED', 'Complete your creator profile first');
  const compliance = await getSetting(sql, 'compliance');
  const age = ageOn(input.dateOfBirth);
  if (!(age >= 0 && age < 120)) throw badRequest('Check your date of birth', { dateOfBirth: 'Enter a valid date' });
  if (age < compliance.minimumCreatorAge) {
    throw badRequest(`Creators must be ${compliance.minimumCreatorAge} or older`, { dateOfBirth: `You must be ${compliance.minimumCreatorAge} or older` });
  }
  const link = await uaePassLink(ctx, sql, user.id);
  if (input.idType === 'uae_pass') {
    if (!link.verified) throw badRequest('Link a verified UAE PASS account first, or upload your Emirates ID or passport', { idType: 'UAE PASS is not linked' });
  } else if (!input.idUploadId) {
    const existing = await sql.maybe(`SELECT 1 FROM verification_documents WHERE user_id=$1 AND kind='identity'`, [user.id]);
    if (!existing) throw badRequest('Add a photo or scan of your ID', { idUploadId: 'Required' });
  }
  if (input.licenceExpiresOn && expired(input.licenceExpiresOn)) throw badRequest('This licence has expired', { licenceExpiresOn: 'Enter a licence that is still valid' });
  await addDocument(sql, user.id, 'identity', input.idUploadId);
  await addDocument(sql, user.id, 'freelance_licence', input.licenceUploadId);
  await sql.exec(
    `UPDATE creator_profiles SET legal_name=$2, date_of_birth=$3, residency=$4, id_type=$5, licence_number=$6, licence_authority=$7, licence_expires_on=$8, trn=$9,
       legal_submitted_at=now(), identity_status='pending', identity_review_note=NULL WHERE id=$1`,
    [user.creatorId, input.legalName, input.dateOfBirth, input.residency, input.idType, input.licenceNumber ?? null, input.licenceAuthority ?? null, input.licenceExpiresOn ?? null, input.trn ?? null],
  );
}

/** Checkout guard. The reason is specific so the app can send the business to the right screen. */
export async function assertBusinessCanPay(sql: Sql, businessId: string): Promise<void> {
  const compliance = await getSetting(sql, 'compliance');
  if (!compliance.requireBusinessVerificationToPay) return;
  const b = await sql.one<{ verification_status: string; licence_expires_on: Date | string | null; legal_submitted_at: Date | null }>(
    `SELECT verification_status, licence_expires_on, legal_submitted_at FROM business_profiles WHERE id=$1`,
    [businessId],
  );
  if (!b.legal_submitted_at) throw new AppError(409, 'BUSINESS_VERIFICATION_REQUIRED', 'Add your trade licence details before paying. It takes a few minutes.');
  if (b.verification_status !== 'verified') throw new AppError(409, 'BUSINESS_VERIFICATION_PENDING', 'Our team is still checking your trade licence. You can pay as soon as it is verified.');
  if (expired(b.licence_expires_on)) throw new AppError(409, 'TRADE_LICENCE_EXPIRED', 'Your trade licence has expired. Update it before paying.');
}

/** Payout guard, used for staff payouts and creator cash out alike. */
export async function assertCreatorCanBePaid(sql: Sql, creatorId: string): Promise<void> {
  const compliance = await getSetting(sql, 'compliance');
  if (!compliance.requireCreatorIdentityForPayout) return;
  const c = await sql.one<{ identity_status: string }>(`SELECT identity_status FROM creator_profiles WHERE id=$1`, [creatorId]);
  if (c.identity_status === 'not_submitted') throw new AppError(409, 'IDENTITY_VERIFICATION_REQUIRED', 'The creator has not added their identity details yet. Payouts open once they are verified.');
  if (c.identity_status !== 'verified') throw new AppError(409, 'IDENTITY_VERIFICATION_PENDING', "The creator's identity is still being checked. Payouts open once it is verified.");
}

/** Staff view: the details plus document ids. Each document is opened through an audited endpoint. */
export async function legalReviewView(ctx: AppContext, sql: Sql, userId: string, role: 'business' | 'creator') {
  const profile = await legalProfile(ctx, sql, { id: userId, role });
  const docs = await latestDocuments(sql, userId);
  return { ...profile, documents: docs.map((d) => ({ id: d.id, kind: d.kind, status: d.status, uploadedAt: iso(d.created_at)! })) };
}

/**
 * After a business submits its licence details: ask the licence lookup service and decide by rule.
 * A full match verifies. A clear failure (not found, inactive, expired, wrong name or date) rejects
 * with feedback the business can act on. Anything the service cannot judge goes to staff. The
 * business can always ask for a person to review a rejection.
 */
export async function tryAutoVerifyBusiness(ctx: AppContext, businessId: string): Promise<'verified' | 'rejected' | 'staff'> {
  if (!ctx.licenceCheck.available) return readLicenceFile(ctx, businessId);
  const sql = ctx.db.sql;
  const b = await sql.one<{ owner_user_id: string; legal_name: string; trade_licence_number: string; licence_authority: string; licence_expires_on: Date | string }>(
    `SELECT owner_user_id, legal_name, trade_licence_number, licence_authority, licence_expires_on FROM business_profiles WHERE id=$1`,
    [businessId],
  );
  const expiresOn = day(b.licence_expires_on)!;
  let issues: string[];
  try {
    const found = await ctx.licenceCheck.lookup({ licenceNumber: b.trade_licence_number, authority: b.licence_authority });
    issues = compareLicence({ legalName: b.legal_name, licenceNumber: b.trade_licence_number, expiresOn }, found);
  } catch {
    issues = ['lookup_unavailable'];
  }
  const { decision, feedback } = decideLicence(issues);
  const system = { id: null, role: 'system' };
  if (decision === 'staff') {
    await audit(sql, system, 'business.auto_check.needs_staff', 'business_profile', businessId, { provider: ctx.licenceCheck.name, issues });
    return 'staff';
  }
  await ctx.db.tx(async (tx) => {
    // Only a still-pending submission is decided, so a staff decision made in the meantime stands.
    const moved = await tx.exec(
      decision === 'approve'
        ? `UPDATE business_profiles SET status='active', verification_status='verified', review_note=NULL WHERE id=$1 AND verification_status='pending'`
        : `UPDATE business_profiles SET verification_status='rejected', review_note=$2 WHERE id=$1 AND verification_status='pending'`,
      decision === 'approve' ? [businessId] : [businessId, feedback.join(' ')],
    );
    if (!moved) return;
    await tx.exec(
      `UPDATE verification_documents SET status=$2 WHERE user_id=$1 AND kind IN ('trade_licence','signatory_id','vat_certificate') AND status='pending'`,
      [b.owner_user_id, decision === 'approve' ? 'accepted' : 'rejected'],
    );
    await notify(ctx, tx, b.owner_user_id, 'legal_reviewed', {});
    await audit(tx, system, `business.auto_check.${decision === 'approve' ? 'verified' : 'rejected'}`, 'business_profile', businessId, { provider: ctx.licenceCheck.name, issues });
  });
  return decision === 'approve' ? 'verified' : 'rejected';
}

/**
 * No registry lookup is connected, so the uploaded licence file is read and compared with what the
 * business typed. A mismatch is rejected with feedback. A file that agrees still goes to staff,
 * because a reading cannot prove the licence is genuine or active; staff then only check that.
 */
async function readLicenceFile(ctx: AppContext, businessId: string): Promise<'verified' | 'rejected' | 'staff'> {
  const sql = ctx.db.sql;
  const system = { id: null, role: 'system' };
  if (!ctx.licenceReader) return 'staff';
  const b = await sql.one<{ owner_user_id: string; legal_name: string; trade_licence_number: string; licence_expires_on: Date | string }>(
    `SELECT owner_user_id, legal_name, trade_licence_number, licence_expires_on FROM business_profiles WHERE id=$1`,
    [businessId],
  );
  const doc = await sql.maybe<{ storage_key: string; mime_type: string }>(
    `SELECT u.storage_key, u.mime_type FROM verification_documents d JOIN uploads u ON u.id=d.upload_id WHERE d.user_id=$1 AND d.kind='trade_licence' AND u.status='uploaded' ORDER BY d.created_at DESC LIMIT 1`,
    [b.owner_user_id],
  );
  if (!doc) return 'staff';
  let issues: string[];
  let feedback: string[];
  try {
    const chunks: Buffer[] = [];
    for await (const c of await ctx.storage.get(doc.storage_key)) chunks.push(Buffer.from(c as Buffer));
    const read = await ctx.licenceReader.read({ bytes: Buffer.concat(chunks), mime: doc.mime_type });
    ({ issues, feedback } = compareDocument({ legalName: b.legal_name, licenceNumber: b.trade_licence_number, expiresOn: day(b.licence_expires_on)! }, read));
  } catch {
    await audit(sql, system, 'business.auto_check.needs_staff', 'business_profile', businessId, { provider: 'licence_reader', issues: ['reader_unavailable'] });
    return 'staff';
  }
  if (!issues.length) {
    // A matching file is approved only when an admin allows it. The audit entry says the licence was
    // not checked at the authority, so staff can spot check later.
    if (!(await getSetting(sql, 'compliance')).autoApproveLicenceFromFile) {
      await audit(sql, system, 'business.auto_check.needs_staff', 'business_profile', businessId, { provider: 'licence_reader', issues: ['file_matches_details'] });
      return 'staff';
    }
    const approved = await ctx.db.tx(async (tx) => {
      const moved = await tx.exec(`UPDATE business_profiles SET status='active', verification_status='verified', review_note=NULL WHERE id=$1 AND verification_status='pending'`, [businessId]);
      if (!moved) return false;
      await tx.exec(`UPDATE verification_documents SET status='accepted' WHERE user_id=$1 AND kind IN ('trade_licence','signatory_id','vat_certificate') AND status='pending'`, [b.owner_user_id]);
      await notify(ctx, tx, b.owner_user_id, 'legal_reviewed', {});
      await audit(tx, system, 'business.auto_check.verified', 'business_profile', businessId, { provider: 'licence_reader', basis: 'file_matches_details', checkedAtAuthority: false });
      return true;
    });
    return approved ? 'verified' : 'staff';
  }
  await ctx.db.tx(async (tx) => {
    const moved = await tx.exec(`UPDATE business_profiles SET verification_status='rejected', review_note=$2 WHERE id=$1 AND verification_status='pending'`, [businessId, feedback.join(' ')]);
    if (!moved) return;
    await tx.exec(`UPDATE verification_documents SET status='rejected' WHERE user_id=$1 AND kind='trade_licence' AND status='pending'`, [b.owner_user_id]);
    await notify(ctx, tx, b.owner_user_id, 'legal_reviewed', {});
    await audit(tx, system, 'business.auto_check.rejected', 'business_profile', businessId, { provider: 'licence_reader', issues });
  });
  return 'rejected';
}

/**
 * After a creator submits identity details. UAE PASS at a verified level is accepted directly. A
 * document check runs through the identity service when one is connected. Clear failures are
 * rejected with feedback, unclear results go to staff.
 */
export async function tryAutoVerifyCreator(ctx: AppContext, creatorId: string): Promise<'verified' | 'rejected' | 'staff'> {
  const sql = ctx.db.sql;
  const c = await sql.one<{ user_id: string; legal_name: string; date_of_birth: Date | string; id_type: string }>(
    `SELECT user_id, legal_name, date_of_birth, id_type FROM creator_profiles WHERE id=$1`,
    [creatorId],
  );
  const compliance = await getSetting(sql, 'compliance');
  const system = { id: null, role: 'system' };
  let decision: AutoDecision['decision'] = 'staff';
  let feedback: string[] = [];
  let source = 'none';
  if (c.id_type === 'uae_pass') {
    const link = await uaePassLink(ctx, sql, c.user_id);
    if (link.verified) {
      decision = 'approve';
      source = 'uae_pass';
    }
  } else if (ctx.identityCheck.available) {
    source = ctx.identityCheck.name;
    const doc = await sql.maybe<{ upload_id: string }>(`SELECT upload_id FROM verification_documents WHERE user_id=$1 AND kind='identity' ORDER BY created_at DESC LIMIT 1`, [c.user_id]);
    try {
      const result = await ctx.identityCheck.check({ userId: c.user_id, idUploadId: doc?.upload_id ?? null });
      ({ decision, feedback } = decideIdentity({ legalName: c.legal_name, dateOfBirth: day(c.date_of_birth)!, minimumAge: compliance.minimumCreatorAge }, result));
    } catch {
      decision = 'staff';
    }
  }
  if (decision === 'staff') {
    await audit(sql, system, 'creator.auto_check.needs_staff', 'creator_profile', creatorId, { source });
    return 'staff';
  }
  await applyCreatorDecision(ctx, creatorId, c.user_id, decision, feedback, source);
  return decision === 'approve' ? 'verified' : 'rejected';
}

/** Writes an automatic creator identity decision. Only a still-pending check is changed, so a staff decision stands. */
async function applyCreatorDecision(ctx: AppContext, creatorId: string, userId: string, decision: 'approve' | 'reject', feedback: string[], source: string): Promise<void> {
  const system = { id: null, role: 'system' };
  await ctx.db.tx(async (tx) => {
    const moved = await tx.exec(
      `UPDATE creator_profiles SET identity_status=$2, identity_review_note=$3, identity_reviewed_at=now() WHERE id=$1 AND identity_status='pending'`,
      [creatorId, decision === 'approve' ? 'verified' : 'rejected', decision === 'approve' ? null : feedback.join(' ')],
    );
    if (!moved) return;
    await tx.exec(`UPDATE verification_documents SET status=$2 WHERE user_id=$1 AND kind IN ('identity','freelance_licence') AND status='pending'`, [userId, decision === 'approve' ? 'accepted' : 'rejected']);
    await notify(ctx, tx, userId, 'legal_reviewed', {});
    await audit(tx, system, `creator.auto_check.${decision === 'approve' ? 'verified' : 'rejected'}`, 'creator_profile', creatorId, { source });
  });
}

/** A creator starts the hosted ID check. Their legal details must be submitted first so the result can be compared. */
export async function startIdentitySession(ctx: AppContext, user: AuthUser): Promise<{ url: string }> {
  if (!ctx.didit || user.role !== 'creator' || !user.creatorId) throw conflict('ID_CHECK_UNAVAILABLE', 'The ID check is not available yet');
  const c = await ctx.db.sql.one<{ legal_name: string | null; date_of_birth: Date | string | null; identity_status: string }>(
    `SELECT legal_name, date_of_birth, identity_status FROM creator_profiles WHERE id=$1`,
    [user.creatorId],
  );
  if (!c.legal_name || !c.date_of_birth || c.identity_status === 'not_submitted') throw conflict('LEGAL_DETAILS_FIRST', 'Save your legal name and date of birth first');
  if (c.identity_status === 'verified') throw conflict('ALREADY_VERIFIED', 'Your identity is already verified');
  const session = await ctx.didit.createSession({ userId: user.id, callbackUrl: ctx.cfg.DIDIT_RETURN_URL });
  await ctx.db.sql.exec(`INSERT INTO identity_sessions (user_id, provider, provider_session_id) VALUES ($1,'didit',$2)`, [user.id, session.sessionId]);
  return { url: session.url };
}

/**
 * Didit tells us a session ended. The webhook is only a trigger: the decision is fetched from Didit
 * with our key. Unclear results go to staff, a clear failure is rejected with feedback.
 */
export async function handleDiditWebhook(ctx: AppContext, rawBody: string, headers: { signature?: string; signatureV2?: string; timestamp?: string }): Promise<'ignored' | 'verified' | 'rejected' | 'staff'> {
  if (!ctx.didit || !ctx.didit.verifyWebhook(rawBody, headers)) throw new AppError(401, 'BAD_SIGNATURE', 'Invalid webhook signature');
  let body: { session_id?: string; status?: string };
  try {
    body = JSON.parse(rawBody);
  } catch {
    throw badRequest('Invalid body');
  }
  if (!body.session_id || !['Approved', 'Declined', 'In Review'].includes(body.status ?? '')) return 'ignored';
  const row = await ctx.db.sql.maybe<{ id: string; user_id: string; status: string }>(`SELECT id, user_id, status FROM identity_sessions WHERE provider_session_id=$1`, [body.session_id]);
  if (!row || row.status === 'completed') return 'ignored';
  const c = await ctx.db.sql.one<{ id: string; legal_name: string; date_of_birth: Date | string }>(`SELECT id, legal_name, date_of_birth FROM creator_profiles WHERE user_id=$1`, [row.user_id]);
  const compliance = await getSetting(ctx.db.sql, 'compliance');
  let outcome: 'verified' | 'rejected' | 'staff' = 'staff';
  let feedback: string[] = [];
  let decision: AutoDecision['decision'] = 'staff';
  try {
    const result = await ctx.didit.fetchResult(body.session_id);
    ({ decision, feedback } = decideIdentity({ legalName: c.legal_name, dateOfBirth: day(c.date_of_birth)!, minimumAge: compliance.minimumCreatorAge }, result));
  } catch {
    decision = 'staff';
  }
  if (body.status === 'In Review' && decision === 'approve') decision = 'staff';
  if (decision === 'staff') {
    await audit(ctx.db.sql, { id: null, role: 'system' }, 'creator.auto_check.needs_staff', 'creator_profile', c.id, { source: 'didit' });
  } else {
    await applyCreatorDecision(ctx, c.id, row.user_id, decision, feedback, 'didit');
    outcome = decision === 'approve' ? 'verified' : 'rejected';
  }
  await ctx.db.sql.exec(`UPDATE identity_sessions SET status='completed', outcome=$2, completed_at=now() WHERE id=$1`, [row.id, outcome]);
  return outcome;
}

/** A rejected person can ask for a human to look at the decision instead of resubmitting. */
export async function requestHumanReview(ctx: AppContext, user: AuthUser): Promise<void> {
  const sql = ctx.db.sql;
  const system = { id: user.id, role: user.role };
  if (user.role === 'business' && user.businessId) {
    const moved = await sql.exec(
      `UPDATE business_profiles SET verification_status='pending', review_note='The business asked for a person to review the automatic decision.' WHERE id=$1 AND verification_status='rejected'`,
      [user.businessId],
    );
    if (!moved) throw conflict('NOTHING_TO_REVIEW', 'There is no rejected check to review');
    await audit(sql, system, 'business.review_requested', 'business_profile', user.businessId);
  } else if (user.role === 'creator' && user.creatorId) {
    const moved = await sql.exec(
      `UPDATE creator_profiles SET identity_status='pending', identity_review_note='The creator asked for a person to review the automatic decision.' WHERE id=$1 AND identity_status='rejected'`,
      [user.creatorId],
    );
    if (!moved) throw conflict('NOTHING_TO_REVIEW', 'There is no rejected check to review');
    await audit(sql, system, 'creator.review_requested', 'creator_profile', user.creatorId);
  }
}

/**
 * Deletes ID document files once they have been decided and the retention period has passed. The
 * decision stays on the profile; only the image or PDF is removed. Trade licences are not touched.
 */
export async function purgeIdDocuments(ctx: AppContext): Promise<number> {
  const { idDocumentRetentionDays } = await getSetting(ctx.db.sql, 'compliance');
  const rows = await ctx.db.sql.many<{ id: string; storage_key: string }>(
    `SELECT u.id, u.storage_key FROM verification_documents d JOIN uploads u ON u.id = d.upload_id
      WHERE d.kind IN ('identity','signatory_id') AND d.status IN ('accepted','rejected') AND u.status = 'uploaded'
        AND u.created_at < now() - make_interval(days => $1::int)
      LIMIT 100`,
    [idDocumentRetentionDays],
  );
  for (const r of rows) {
    await ctx.storage.remove(r.storage_key);
    await ctx.db.sql.exec(`UPDATE uploads SET status='deleted', deleted_at=now() WHERE id=$1`, [r.id]);
    await audit(ctx.db.sql, { id: null, role: 'system' }, 'verification_document.purged', 'upload', r.id);
  }
  return rows.length;
}

/**
 * Deletes records from the outgoing message log once they are older than
 * `compliance.outboundMessageRetentionDays`. 0 keeps everything. Nothing else is touched: the
 * notifications a person sees in the app and the audit log stay. One audit entry records the count.
 */
export async function purgeOutboundMessages(ctx: AppContext): Promise<number> {
  const { outboundMessageRetentionDays } = await getSetting(ctx.db.sql, 'compliance');
  if (!Number.isInteger(outboundMessageRetentionDays) || outboundMessageRetentionDays <= 0) return 0;
  const gone = await ctx.db.sql.many<{ id: string }>(
    `DELETE FROM outbound_messages WHERE id IN (
       SELECT id FROM outbound_messages WHERE created_at < now() - make_interval(days => $1::int) LIMIT 1000
     ) RETURNING id`,
    [outboundMessageRetentionDays],
  );
  if (gone.length > 0) {
    await audit(ctx.db.sql, { id: null, role: 'system' }, 'outbound_messages.purged', 'outbound_messages', null, { count: gone.length, olderThanDays: outboundMessageRetentionDays });
  }
  return gone.length;
}
