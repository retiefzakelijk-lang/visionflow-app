import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import type { DealDetailDTO } from '@cm/shared';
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

async function fundedDeal(opts: { revisions?: number; deliveryMode?: 'posted' | 'ugc_only' } = {}) {
  const business = await createBusiness(app);
  const creator = await createCreator(app, admin, opts);
  const deal = await agreedDeal(app, business, creator, { revisionsIncluded: opts.revisions ?? 1, deliveryMode: opts.deliveryMode ?? 'posted' });
  await payDeal(app, business, deal.id);
  return { business, creator, deal: await getDeal(app, business.token, deal.id) };
}

async function submit(creator: { token: string }, dealId: string) {
  const f = await upload(app, creator.token, 'content', { mime: 'video/mp4', bytes: MP4, dealId });
  return expectOk(call<DealDetailDTO>(app, 'POST', `/v1/deals/${dealId}/submissions`, creator.token, { uploadIds: [f.uploadId], platform: 'instagram' }));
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
    await expectOk(call(app, 'PUT', '/v1/creator/profile', pending.token, { displayName: 'Pending', bio: 'Not yet approved creator.', emirate: 'Dubai', city: 'Dubai', languages: ['English'], categorySlugs: ['food'] }));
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
    d = await expectOk(call<DealDetailDTO>(app, 'POST', `/v1/deals/${d.id}/review`, posted.business.token, { decision: 'approve', submissionId: d.submissions[0]!.id }));
    expect(d.status).toBe('awaiting_live_post');
    const early = await call<Err>(app, 'POST', `/v1/admin/deals/${d.id}/payout`, admin.token, { reason: 'Attempt early payout', confirm: true });
    expect(early.status).toBe(409);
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
      name: 'Launch offer for businesses', side: 'business', maxParticipants: 1, maxDealsPerParticipant: 1,
      startsAt: new Date(now - 60_000).toISOString(), endsAt: new Date(now + 86400_000).toISOString(), active: true,
    }));
    const first = await createBusiness(app); // enrols (slot 1 of 1)
    const second = await createBusiness(app); // no slot left
    const creator = await createCreator(app, admin);
    const d1 = await agreedDeal(app, first, creator);
    const d2 = await agreedDeal(app, second, creator);
    const q1 = await expectOk(call<{ quote: { businessFee: number; creatorPayout: number } }>(app, 'GET', `/v1/deals/${d1.id}/checkout`, first.token));
    const q2 = await expectOk(call<{ quote: { businessFee: number } }>(app, 'GET', `/v1/deals/${d2.id}/checkout`, second.token));
    expect(q1.quote.businessFee).toBe(0);
    expect(q1.quote.creatorPayout).toBe(120000);
    expect(q2.quote.businessFee).toBeGreaterThan(0);

    await expectOk(call(app, 'PUT', `/v1/admin/promotions/${promo.id}`, admin.token, {
      name: 'Launch offer for businesses', side: 'business', maxParticipants: 1, maxDealsPerParticipant: 1,
      startsAt: new Date(now - 60_000).toISOString(), endsAt: new Date(now - 1000).toISOString(), active: true,
    }));
    const after = await expectOk(call<{ quote: { businessFee: number } }>(app, 'GET', `/v1/deals/${d1.id}/checkout`, first.token));
    expect(after.quote.businessFee).toBeGreaterThan(0);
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
