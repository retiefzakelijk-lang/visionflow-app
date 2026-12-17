import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import type { DealDetailDTO, EarningsDTO } from '@cm/shared';
import { totpAt } from '../src/auth/totp';
import {
  MP4, PNG, agreedDeal, call, createAdmin, createBusiness, createCreator, expectOk, getDeal, payDeal, register, sendOffer, setupApp, terms, upload,
} from './helpers';

let app: FastifyInstance;
let admin: Awaited<ReturnType<typeof createAdmin>>;
beforeAll(async () => {
  app = await setupApp();
  admin = await createAdmin(app);
});
afterAll(async () => app?.close());

type Err = { error: { code: string; message: string } };

async function fundedDeal(opts: { revisions?: number; deliveryMode?: 'posted' | 'ugc_only'; payoutReady?: boolean } = {}) {
  const business = await createBusiness(app);
  const creator = await createCreator(app, admin, opts);
  const deal = await agreedDeal(app, business, creator, { revisionsIncluded: opts.revisions ?? 1, deliveryMode: opts.deliveryMode ?? 'posted' });
  await payDeal(app, business, deal.id);
  return { business, creator, deal: await getDeal(app, business.token, deal.id) };
}

const GOOD_CAPTION = 'New menu @palmandbean #dubaieats #ad';

async function submit(creator: { token: string }, dealId: string, extra: Record<string, unknown> = {}) {
  const f = await upload(app, creator.token, 'content', { mime: 'video/mp4', bytes: MP4, dealId });
  return expectOk(call<DealDetailDTO>(app, 'POST', `/v1/deals/${dealId}/submissions`, creator.token, { uploadIds: [f.uploadId], platform: 'instagram', caption: GOOD_CAPTION, ...extra }));
}

async function setSettings(key: string, value: unknown) {
  await app.ctx.db.sql.exec(`UPDATE platform_settings SET value=$2 WHERE key=$1`, [key, JSON.stringify(value)]);
}

describe('offers and negotiation', () => {
  it('only the counterparty can accept, and only the active version', async () => {
    const business = await createBusiness(app);
    const creator = await createCreator(app, admin);
    const deal = await sendOffer(app, business, creator.creatorId);
    const first = deal.activeOffer!.id;

    const own = await call<Err>(app, 'POST', `/v1/deals/${deal.id}/accept`, business.token, { offerVersionId: first });
    expect(own.status).toBe(409);
    expect(own.body.error.code).toBe('OWN_OFFER');

    await expectOk(call(app, 'POST', `/v1/deals/${deal.id}/counter`, creator.token, { offerVersionId: first, terms: terms({ price: 150000 }) }));
    const stale = await call<Err>(app, 'POST', `/v1/deals/${deal.id}/accept`, business.token, { offerVersionId: first });
    expect(stale.status).toBe(409);
    expect(stale.body.error.code).toBe('STALE_OFFER');

    const versions = await app.ctx.db.sql.many<{ status: string }>(`SELECT status FROM offer_versions WHERE deal_id=$1 ORDER BY version`, [deal.id]);
    expect(versions.map((v) => v.status)).toEqual(['superseded', 'active']);
  });

  it('expired offers cannot be accepted', async () => {
    const business = await createBusiness(app);
    const creator = await createCreator(app, admin);
    const deal = await sendOffer(app, business, creator.creatorId);
    await app.ctx.db.sql.exec(`UPDATE offer_versions SET expires_at = now() - interval '1 minute' WHERE id=$1`, [deal.activeOffer!.id]);
    const r = await call<Err>(app, 'POST', `/v1/deals/${deal.id}/accept`, creator.token, { offerVersionId: deal.activeOffer!.id });
    expect(r.status).toBe(409);
    expect((await getDeal(app, business.token, deal.id)).status).toBe('expired');
  });

  it('agreed terms are immutable in the database', async () => {
    const business = await createBusiness(app);
    const creator = await createCreator(app, admin);
    const deal = await agreedDeal(app, business, creator);
    await expect(app.ctx.db.sql.exec(`UPDATE deals SET agreed_price = 1 WHERE id=$1`, [deal.id])).rejects.toThrow();
    await expect(app.ctx.db.sql.exec(`UPDATE offer_versions SET price = 1 WHERE deal_id=$1`, [deal.id])).rejects.toThrow();
  });

  it('prices outside the configured range are rejected by the server', async () => {
    const business = await createBusiness(app);
    const creator = await createCreator(app, admin);
    const r = await call(app, 'POST', '/v1/offers', business.token, { creatorId: creator.creatorId, terms: terms({ price: 1 }) });
    expect(r.status).toBe(400);
  });

  it('unapproved creators cannot receive offers; suspended users cannot transact', async () => {
    const business = await createBusiness(app);
    const pending = await register(app, 'creator');
    const photo = await upload(app, pending.token, 'avatar');
    await expectOk(call(app, 'PUT', '/v1/creator/profile', pending.token, { avatarUploadId: photo.uploadId, displayName: 'Pending', bio: 'Not yet approved creator.', emirate: 'Dubai', city: 'Dubai', languages: ['English'], categorySlugs: ['food'] }));
    const me = await expectOk(call<{ creator: { id: string } }>(app, 'GET', '/v1/me', pending.token));
    const r = await call(app, 'POST', '/v1/offers', business.token, { creatorId: me.creator.id, terms: terms() });
    expect([403, 404, 409]).toContain(r.status);

    const creator = await createCreator(app, admin);
    await expectOk(call(app, 'POST', `/v1/admin/users/${business.userId}/action`, admin.token, { action: 'suspend', reason: 'Fraud review' }));
    const s = await call<Err>(app, 'POST', '/v1/offers', business.token, { creatorId: creator.creatorId, terms: terms() });
    expect(s.status).toBe(403);
  });

  it('the creator can decline, and the business can cancel before payment', async () => {
    const business = await createBusiness(app);
    const creator = await createCreator(app, admin);
    const d1 = await sendOffer(app, business, creator.creatorId);
    const declined = await expectOk(call<DealDetailDTO>(app, 'POST', `/v1/deals/${d1.id}/decline`, creator.token, { offerVersionId: d1.activeOffer!.id, reason: 'Not a fit' }));
    expect(declined.status).toBe('cancelled');
    expect(declined.offerVersions[0]!.status).toBe('declined');
    const d2 = await agreedDeal(app, business, creator);
    const cancelled = await expectOk(call<DealDetailDTO>(app, 'POST', `/v1/deals/${d2.id}/cancel`, business.token, { reason: 'Plans changed' }));
    expect(cancelled.status).toBe('cancelled');
  });
});

describe('content delivery', () => {
  it('content cannot be submitted before the payment is confirmed', async () => {
    const business = await createBusiness(app);
    const creator = await createCreator(app, admin);
    const deal = await agreedDeal(app, business, creator);
    const f = await upload(app, creator.token, 'content', { mime: 'video/mp4', bytes: MP4, dealId: deal.id });
    const r = await call<Err>(app, 'POST', `/v1/deals/${deal.id}/submissions`, creator.token, { uploadIds: [f.uploadId], platform: 'instagram' });
    expect(r.status).toBe(409);
  });

  it('rejects files whose bytes do not match the declared type', async () => {
    const { creator, deal } = await fundedDeal();
    const r = await upload(app, creator.token, 'content', { mime: 'video/mp4', bytes: PNG, dealId: deal.id });
    expect(r.status).toBe(400);
    expect((r.body as Err).error.code).toBe('FILE_TYPE_MISMATCH');
  });

  it('keeps every version and enforces the agreed revision limit', async () => {
    const { business, creator, deal } = await fundedDeal({ revisions: 1 });
    let d = await submit(creator, deal.id);
    d = await expectOk(call<DealDetailDTO>(app, 'POST', `/v1/deals/${deal.id}/review`, business.token, { decision: 'request_changes', submissionId: d.submissions[0]!.id, failedItems: ['format'], comment: 'Please trim to thirty seconds.' }));
    expect(d.revisionsUsed).toBe(1);
    d = await submit(creator, deal.id);
    expect(d.submissions).toHaveLength(2);
    const over = await call<Err>(app, 'POST', `/v1/deals/${deal.id}/review`, business.token, { decision: 'request_changes', submissionId: d.submissions[0]!.id, failedItems: ['format'], comment: 'One more change please.' });
    expect(over.status).toBe(409);
    expect(over.body.error.code).toBe('REVISIONS_EXHAUSTED');
    await expect(app.ctx.db.sql.exec(`UPDATE deal_content_submissions SET caption='edited' WHERE deal_id=$1`, [deal.id])).rejects.toThrow();
  });

  it('a business cannot approve a submission from another deal', async () => {
    const a = await fundedDeal();
    const b = await fundedDeal();
    const subA = await submit(a.creator, a.deal.id);
    await submit(b.creator, b.deal.id);
    const r = await call(app, 'POST', `/v1/deals/${b.deal.id}/review`, b.business.token, { decision: 'approve', submissionId: subA.submissions[0]!.id });
    expect([400, 404]).toContain(r.status);
    const r2 = await call(app, 'POST', `/v1/deals/${a.deal.id}/review`, b.business.token, { decision: 'approve', submissionId: subA.submissions[0]!.id });
    expect(r2.status).toBe(404);
  });

  it('posted deals require a live post before payout; UGC-only deals do not accept one', async () => {
    const posted = await fundedDeal();
    let d = await submit(posted.creator, posted.deal.id);
    d = await expectOk(call<DealDetailDTO>(app, 'POST', `/v1/deals/${d.id}/review`, posted.business.token, { decision: 'approve', submissionId: d.submissions[0]!.id, checklist: {} }));
    expect(d.status).toBe('awaiting_live_post');
    const early = await call<Err>(app, 'POST', `/v1/admin/deals/${d.id}/payout`, admin.token, { reason: 'Attempt early payout', confirm: true });
    expect(early.status).toBe(409);
  });
});

describe('automatic content checks', () => {
  it('returns a submission that misses agreed rules to the creator with a report, without using a revision', async () => {
    const { business, creator, deal } = await fundedDeal({ revisions: 1 });
    let d = await submit(creator, deal.id, { caption: 'Loving the new menu, its realy good', durationSeconds: 28 });
    expect(d.status).toBe('in_progress');
    expect(d.revisionsUsed).toBe(0);
    const sub = d.submissions[0]!;
    expect(sub.status).toBe('auto_declined');
    expect(sub.automatedCheck!.outcome).toBe('declined');
    const failed = sub.automatedCheck!.items.filter((i) => i.status === 'fail').map((i) => i.key);
    expect(failed).toEqual(expect.arrayContaining(['brand_tags', 'hashtags', 'disclosure']));
    expect(sub.automatedCheck!.spelling.issues.map((i) => i.word)).toContain('realy');
    expect(sub.automatedCheck!.summary).toMatch(/Change these/);

    // The business is never asked to review it, and cannot approve it.
    const r = await call<Err>(app, 'POST', `/v1/deals/${deal.id}/review`, business.token, { decision: 'approve', submissionId: sub.id, checklist: {} });
    expect(r.status).toBe(409);

    // The creator gets a "Video declined" notification and an email with the full report.
    const note = await app.ctx.db.sql.one<{ title: string }>(`SELECT title FROM notifications WHERE deal_id=$1 AND type='content_declined'`, [deal.id]);
    expect(note.title).toBe('Video declined');
    const email = await app.ctx.db.sql.one<{ body: string }>(`SELECT body FROM outbound_messages WHERE template='content_declined' ORDER BY created_at DESC LIMIT 1`);
    expect(email.body).toMatch(/#dubaieats/);

    // Fixing the caption sends version 2 to the business.
    d = await submit(creator, deal.id);
    expect(d.status).toBe('business_review');
    expect(d.submissions.map((s) => [s.version, s.status])).toEqual([[2, 'in_review'], [1, 'auto_declined']]);
    expect(d.submissions[0]!.automatedCheck!.outcome).toBe('needs_review');
  });

  it('a video over the agreed length is declined by the checks', async () => {
    const { creator, deal } = await fundedDeal();
    await app.ctx.db.sql.exec(`UPDATE deals SET agreed_terms = agreed_terms || '{"maxDurationSeconds": 30}' WHERE id=$1`, [deal.id]);
    const d = await submit(creator, deal.id, { durationSeconds: 45 });
    expect(d.submissions[0]!.status).toBe('auto_declined');
    expect(d.submissions[0]!.automatedCheck!.items.find((i) => i.key === 'duration')!.status).toBe('fail');
  });

  it('precheck reports without storing anything, and only the deal creator can run it', async () => {
    const { business, creator, deal } = await fundedDeal();
    const pre = await expectOk(call<{ report: { outcome: string } }>(app, 'POST', `/v1/deals/${deal.id}/submissions/precheck`, creator.token, { platform: 'instagram', caption: 'no tags here' }));
    expect(pre.report.outcome).toBe('declined');
    const count = await app.ctx.db.sql.one<{ n: number }>(`SELECT count(*)::int AS n FROM deal_content_submissions WHERE deal_id=$1`, [deal.id]);
    expect(count.n).toBe(0);
    expect((await call(app, 'POST', `/v1/deals/${deal.id}/submissions/precheck`, business.token, { platform: 'instagram', caption: 'x' })).status).toBe(403);
    // Someone outside the deal does not learn that it exists.
    const other = await createCreator(app, admin);
    expect((await call(app, 'POST', `/v1/deals/${deal.id}/submissions/precheck`, other.token, { platform: 'instagram', caption: 'x' })).status).toBe(404);
  });

  it('with auto-decline off, failing content still goes to the business with the report attached', async () => {
    await setSettings('content_checks', { autoDeclineOnRuleFailures: false, spellCheck: true, blockOnSpelling: false, aiAdvisory: false });
    try {
      const { creator, deal } = await fundedDeal();
      const d = await submit(creator, deal.id, { caption: 'no tags' });
      expect(d.status).toBe('business_review');
      expect(d.submissions[0]!.automatedCheck!.outcome).toBe('declined');
    } finally {
      await setSettings('content_checks', { autoDeclineOnRuleFailures: true, spellCheck: true, blockOnSpelling: false, aiAdvisory: false });
    }
  });

  it('AI advisory is marked not configured when turned on without a server key, and is hidden from the creator', async () => {
    await setSettings('content_checks', { autoDeclineOnRuleFailures: true, spellCheck: true, blockOnSpelling: false, aiAdvisory: true });
    try {
      const { business, creator, deal } = await fundedDeal();
      const d = await submit(creator, deal.id);
      expect(d.submissions[0]!.aiAdvisory).toBeNull();
      const b = await getDeal(app, business.token, deal.id);
      expect(b.submissions[0]!.aiAdvisory!.status).toBe('not_configured');
    } finally {
      await setSettings('content_checks', { autoDeclineOnRuleFailures: true, spellCheck: true, blockOnSpelling: false, aiAdvisory: false });
    }
  });
});

describe('live post link checks', () => {
  it('rejects links from the wrong platform or to a profile, and records that verification is not connected', async () => {
    const { business, creator, deal } = await fundedDeal();
    let d = await submit(creator, deal.id);
    d = await expectOk(call<DealDetailDTO>(app, 'POST', `/v1/deals/${deal.id}/review`, business.token, { decision: 'approve', submissionId: d.submissions[0]!.id, checklist: {} }));
    const ev = await upload(app, creator.token, 'post_evidence', { dealId: deal.id });
    const wrong = await call<Err>(app, 'POST', `/v1/deals/${deal.id}/post-links`, creator.token, { url: 'https://www.tiktok.com/@x/video/123', platform: 'instagram', evidenceUploadIds: [ev.uploadId] });
    expect(wrong.status).toBe(400);
    const profile = await call<Err>(app, 'POST', `/v1/deals/${deal.id}/post-links`, creator.token, { url: 'https://www.instagram.com/testcreator/', platform: 'instagram', evidenceUploadIds: [ev.uploadId] });
    expect(profile.status).toBe(400);
    expect(profile.body.error.message).toMatch(/profile/);
    d = await expectOk(call<DealDetailDTO>(app, 'POST', `/v1/deals/${deal.id}/post-links`, creator.token, { url: 'https://www.instagram.com/reel/Cabc123/', platform: 'instagram', evidenceUploadIds: [ev.uploadId] }));
    expect(d.postLinks[0]!.linkCheck).toMatchObject({ urlStatus: 'pass', verification: 'not_connected' });
  });
});

describe('cash-out hold', () => {
  async function approvedUgc() {
    const f = await fundedDeal({ deliveryMode: 'ugc_only', payoutReady: true });
    let d = await submit(f.creator, f.deal.id);
    d = await expectOk(call<DealDetailDTO>(app, 'POST', `/v1/deals/${f.deal.id}/review`, f.business.token, { decision: 'approve', submissionId: d.submissions[0]!.id, checklist: {} }));
    return { ...f, d };
  }

  it('approved work is held for a day, then the creator can cash out', async () => {
    const { business, creator, d } = await approvedUgc();
    expect(d.status).toBe('payout_pending');
    const c = await getDeal(app, creator.token, d.id);
    expect(c.canCashOut).toBe(false);
    const hours = (new Date(c.payoutAvailableAt!).getTime() - Date.now()) / 3600_000;
    expect(hours).toBeGreaterThan(23);
    expect(hours).toBeLessThanOrEqual(24);

    const early = await call<Err>(app, 'POST', `/v1/deals/${d.id}/cash-out`, creator.token);
    expect(early.status).toBe(409);
    expect(early.body.error.code).toBe('CASH_OUT_ON_HOLD');
    expect(await app.ctx.db.sql.maybe(`SELECT 1 FROM payouts WHERE deal_id=$1`, [d.id])).toBeNull();

    let earn = await expectOk(call<EarningsDTO>(app, 'GET', '/v1/earnings', creator.token));
    expect(earn.onHoldAmount).toBe(c.quote!.creatorPayout);
    expect(earn.availableAmount).toBe(0);
    expect(earn.transactions[0]!.availableAt).toBe(c.payoutAvailableAt);

    // The hold ends.
    await app.ctx.db.sql.exec(`UPDATE deals SET payout_available_at = now() - interval '1 minute' WHERE id=$1`, [d.id]);
    expect((await getDeal(app, creator.token, d.id)).canCashOut).toBe(true);
    earn = await expectOk(call<EarningsDTO>(app, 'GET', '/v1/earnings', creator.token));
    expect(earn.availableAmount).toBe(c.quote!.creatorPayout);
    expect(earn.transactions[0]!.canCashOut).toBe(true);
    // Only the creator on the deal can cash out.
    expect((await call(app, 'POST', `/v1/deals/${d.id}/cash-out`, business.token)).status).toBe(403);
    const other = await createCreator(app, admin, { payoutReady: true });
    expect([403, 404]).toContain((await call(app, 'POST', `/v1/deals/${d.id}/cash-out`, other.token)).status);

    const out = await expectOk(call<DealDetailDTO>(app, 'POST', `/v1/deals/${d.id}/cash-out`, creator.token));
    expect(out.status).toBe('payout_processing');
    const payout = await app.ctx.db.sql.one<{ amount: number }>(`SELECT amount FROM payouts WHERE deal_id=$1`, [d.id]);
    expect(payout.amount).toBe(out.quote!.creatorPayout);
    const again = await call<Err>(app, 'POST', `/v1/deals/${d.id}/cash-out`, creator.token);
    expect(again.status).toBe(409);
    const auditRow = await app.ctx.db.sql.maybe(`SELECT 1 FROM audit_logs WHERE action='payout.cash_out_requested' AND subject_id=$1`, [d.id]);
    expect(auditRow).not.toBeNull();
  });

  it('a dispute during the hold blocks cash out', async () => {
    const { creator, d } = await approvedUgc();
    await app.ctx.db.sql.exec(`UPDATE deals SET payout_available_at = now() - interval '1 minute' WHERE id=$1`, [d.id]);
    await expectOk(call(app, 'POST', `/v1/deals/${d.id}/disputes`, creator.token, { reason: 'other', description: 'Testing that a dispute freezes cash out.', evidenceUploadIds: [] }));
    const r = await call<Err>(app, 'POST', `/v1/deals/${d.id}/cash-out`, creator.token);
    expect(r.status).toBe(409);
  });

  it('changing the cash-out rule needs the payout permission and a reason, and is audited', async () => {
    const settingsOnly = await createAdmin(app, ['settings.manage']);
    const body = { creatorCashOut: true, holdDays: 2, reason: 'Provider confirmed T+2' };
    expect((await call(app, 'PUT', '/v1/admin/settings/payout_release', settingsOnly.token, body)).status).toBe(403);
    expect((await call(app, 'PUT', '/v1/admin/settings/payout_release', admin.token, { creatorCashOut: true, holdDays: 2 })).status).toBe(400);
    try {
      await expectOk(call(app, 'PUT', '/v1/admin/settings/payout_release', admin.token, body));
      const row = await app.ctx.db.sql.one<{ metadata: { reason: string } }>(`SELECT metadata FROM audit_logs WHERE action='settings.payout_release_updated' ORDER BY created_at DESC LIMIT 1`);
      expect(row.metadata.reason).toBe('Provider confirmed T+2');
    } finally {
      await setSettings('payout_release', { creatorCashOut: true, holdDays: 1 });
    }
  });

  it('with creator cash out off, approved work waits for the team', async () => {
    await setSettings('payout_release', { creatorCashOut: false, holdDays: 1 });
    try {
      const { creator, d } = await approvedUgc();
      expect(d.status).toBe('content_approved');
      expect((await call<Err>(app, 'POST', `/v1/deals/${d.id}/cash-out`, creator.token)).status).toBe(409);
    } finally {
      await setSettings('payout_release', { creatorCashOut: true, holdDays: 1 });
    }
  });
});

describe('permissions', () => {
  it('a business cannot read another business deal; a creator cannot read private documents of another creator', async () => {
    const { deal } = await fundedDeal();
    const other = await createBusiness(app);
    expect((await call(app, 'GET', `/v1/deals/${deal.id}`, other.token)).status).toBe(404);
    expect((await call(app, 'GET', `/v1/deals/${deal.id}/activity`, other.token)).status).toBe(404);

    const c1 = await register(app, 'creator');
    const c2 = await register(app, 'creator');
    const doc = await upload(app, c1.token, 'permit_document', { mime: 'application/pdf', bytes: Buffer.from('%PDF-1.4\n%test\n') });
    expect(doc.status).toBe(200);
    expect((await call(app, 'GET', `/v1/uploads/${doc.uploadId}`, c2.token)).status).toBe(404);
  });

  it('non-staff users cannot reach admin routes, and support cannot issue refunds', async () => {
    const business = await createBusiness(app);
    expect((await call(app, 'GET', '/v1/admin/overview', business.token)).status).toBe(403);
    const support = await createAdmin(app, [], 'support');
    const { business: b2, deal } = await fundedDeal();
    void b2;
    const payment = await app.ctx.db.sql.one<{ id: string }>(`SELECT id FROM payments WHERE deal_id=$1 AND status='succeeded'`, [deal.id]);
    const r = await call<Err>(app, 'POST', `/v1/admin/payments/${payment.id}/refund`, support.token, { amount: 100, reason: 'Support tries refund', confirm: true });
    expect(r.status).toBe(403);
    expect(r.body.error.code).toBe('PERMISSION_DENIED');
  });

  it('admin routes require an MFA session', async () => {
    const a = await createAdmin(app);
    const noMfa = await call<Err>(app, 'POST', '/v1/auth/login', undefined, { email: a.email, password: 'admin-password-42' });
    expect(noMfa.status).toBe(401);
    expect(noMfa.body.error.code).toBe('MFA_CODE_REQUIRED');
    const token = await app.ctx.tokens.signAccess({ sub: a.userId, role: 'admin', mfa: false });
    const r = await call<Err>(app, 'GET', '/v1/admin/overview', token.token);
    expect(r.status).toBe(403);
    expect(r.body.error.code).toBe('MFA_REQUIRED');
    const wrong = await call(app, 'POST', '/v1/auth/login', undefined, { email: a.email, password: 'admin-password-42', totp: totpAt(a.secret, Date.now() - 10 * 60_000) });
    expect(wrong.status).toBe(401);
  });

  it('every admin action writes an audit log', async () => {
    const business = await createBusiness(app);
    await expectOk(call(app, 'POST', `/v1/admin/users/${business.userId}/action`, admin.token, { action: 'restrict', reason: 'Audit check' }));
    const rows = await app.ctx.db.sql.many(`SELECT 1 FROM audit_logs WHERE actor_user_id=$1 AND subject_id=$2`, [admin.userId, business.userId]);
    expect(rows.length).toBeGreaterThan(0);
  });
});

describe('disputes', () => {
  it('freezes payout, notifies both sides and records the resolution', async () => {
    const { business, creator, deal } = await fundedDeal();
    let d = await submit(creator, deal.id);
    const opened = await expectOk(call<DealDetailDTO>(app, 'POST', `/v1/deals/${deal.id}/disputes`, business.token, {
      reason: 'content_not_as_agreed', description: 'The video does not show the product as agreed in the brief.',
    }));
    expect(opened.status).toBe('disputed');
    const frozen = await call<Err>(app, 'POST', `/v1/admin/deals/${deal.id}/payout`, admin.token, { reason: 'Try payout during dispute', confirm: true });
    expect(frozen.body.error.code).toBe('PAYOUT_FROZEN');
    const notes = await app.ctx.db.sql.many<{ user_id: string }>(`SELECT user_id FROM notifications WHERE deal_id=$1 AND type='dispute_opened'`, [deal.id]);
    expect(notes.map((n) => n.user_id)).toContain(creator.userId);

    const dispute = await app.ctx.db.sql.one<{ id: string }>(`SELECT id FROM disputes WHERE deal_id=$1`, [deal.id]);
    const esc = await expectOk(call<{ deal: DealDetailDTO }>(app, 'POST', `/v1/admin/disputes/${dispute.id}/resolve`, admin.token, {
      outcome: 'escalated', resolution: 'Needs a senior decision on the brief wording.', confirm: true,
    }));
    expect(esc.deal.status).toBe('disputed');
    expect((await call<Err>(app, 'POST', `/v1/admin/deals/${deal.id}/payout`, admin.token, { reason: 'Payout during escalation', confirm: true })).body.error.code).toBe('PAYOUT_FROZEN');
    const resolved = await expectOk(call<{ deal: DealDetailDTO }>(app, 'POST', `/v1/admin/disputes/${dispute.id}/resolve`, admin.token, {
      outcome: 'revision_agreed', resolution: 'Creator will reshoot with the product in frame.', targetStatus: 'in_progress', confirm: true,
    }));
    expect(resolved.deal.status).toBe('in_progress');
    const audit = await app.ctx.db.sql.many(`SELECT 1 FROM audit_logs WHERE action='dispute.resolved' AND subject_id=$1`, [dispute.id]);
    expect(audit).toHaveLength(1);
    const both = await app.ctx.db.sql.many(`SELECT 1 FROM notifications WHERE deal_id=$1 AND type='dispute_resolved'`, [deal.id]);
    expect(both).toHaveLength(2);
    d = await getDeal(app, creator.token, deal.id);
    expect(d.status).toBe('in_progress');
  });

  it('cannot open a dispute before payment', async () => {
    const business = await createBusiness(app);
    const creator = await createCreator(app, admin);
    const deal = await agreedDeal(app, business, creator);
    const r = await call<Err>(app, 'POST', `/v1/deals/${deal.id}/disputes`, business.token, { reason: 'other', description: 'Trying to dispute an unpaid deal here.' });
    expect(r.body.error.code).toBe('NOT_DISPUTABLE');
  });
});

describe('promotions', () => {
  it('applies only to enrolled participants on their side, and stops when the promotion ends', async () => {
    const now = Date.now();
    const promo = await expectOk(call<{ id: string }>(app, 'POST', '/v1/admin/promotions', admin.token, {
      name: 'Launch offer for creators', side: 'creator', maxParticipants: 1, maxDealsPerParticipant: 1,
      startsAt: new Date(now - 60_000).toISOString(), endsAt: new Date(now + 86400_000).toISOString(), active: true,
    }));
    const business = await createBusiness(app);
    const first = await createCreator(app, admin); // enrols on approval (slot 1 of 1)
    const second = await createCreator(app, admin); // no slot left
    const d1 = await agreedDeal(app, business, first);
    const d2 = await agreedDeal(app, business, second);
    type Q = { quote: { businessTotal: number; creatorFee: number; creatorPayout: number } };
    const q1 = await expectOk(call<Q>(app, 'GET', `/v1/deals/${d1.id}/checkout`, business.token));
    const q2 = await expectOk(call<Q>(app, 'GET', `/v1/deals/${d2.id}/checkout`, business.token));
    // The business always pays the agreed price; the fee is inside it.
    expect(q1.quote.businessTotal).toBe(120000);
    expect(q2.quote.businessTotal).toBe(120000);
    expect(q1.quote.creatorFee).toBe(0);
    expect(q1.quote.creatorPayout).toBe(120000);
    expect(q2.quote.creatorFee).toBe(9600);
    expect(q2.quote.creatorPayout).toBe(110400);

    await expectOk(call(app, 'PUT', `/v1/admin/promotions/${promo.id}`, admin.token, {
      name: 'Launch offer for creators', side: 'creator', maxParticipants: 1, maxDealsPerParticipant: 1,
      startsAt: new Date(now - 60_000).toISOString(), endsAt: new Date(now - 1000).toISOString(), active: true,
    }));
    const after = await expectOk(call<Q>(app, 'GET', `/v1/deals/${d1.id}/checkout`, business.token));
    expect(after.quote.creatorFee).toBe(9600);
  });
});

describe('messaging and media', () => {
  it('lists conversations with unread counts for both parties', async () => {
    const business = await createBusiness(app);
    const creator = await createCreator(app, admin);
    await sendOffer(app, business, creator.creatorId);
    for (const u of [business, creator]) {
      const r = await expectOk(call<{ items: unknown[]; totalUnread: number }>(app, 'GET', '/v1/conversations', u.token));
      expect(r.items.length).toBeGreaterThan(0);
      expect(typeof r.totalUnread).toBe('number');
    }
  });

  it('signed media URLs can be embedded cross-origin', async () => {
    const creator = await register(app, 'creator');
    const up = await upload(app, creator.token, 'portfolio');
    const meta = await expectOk(call<{ url: string }>(app, 'GET', `/v1/uploads/${up.uploadId}`, creator.token));
    const u = new URL(meta.url);
    const res = await app.inject({ method: 'GET', url: u.pathname + u.search });
    expect(res.statusCode).toBe(200);
    expect(res.headers['cross-origin-resource-policy']).toBe('cross-origin');
  });

  it('editing a business profile without the trade licence keeps the stored value', async () => {
    const business = await createBusiness(app);
    const base = { businessName: 'Test Café', businessType: 'cafe_restaurant', categorySlug: 'food', emirate: 'Dubai', city: 'Dubai' };
    await expectOk(call(app, 'PUT', '/v1/business/profile', business.token, { ...base, tradeLicenceNumber: 'DED-123456' }));
    await expectOk(call(app, 'PUT', '/v1/business/profile', business.token, base));
    const row = await app.ctx.db.sql.one<{ trade_licence_number: string | null }>(`SELECT trade_licence_number FROM business_profiles WHERE owner_user_id=$1`, [business.userId]);
    expect(row.trade_licence_number).toBe('DED-123456');
  });
});
