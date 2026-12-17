/**
 * Spec §29 — the first complete demonstration, end to end against a real database.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import type { DealDetailDTO, StatsDTO } from '@cm/shared';
import { MP4, agreedDeal, call, setupApp, createAdmin, createBusiness, createCreator, expectOk, getDeal, payDeal, terms, upload } from './helpers';

let app: FastifyInstance;
beforeAll(async () => {
  app = await setupApp();
});
afterAll(async () => app?.close());

describe('complete marketplace flow (posted deliverable)', () => {
  it('runs registration → discovery → negotiation → sandbox payment → delivery → payout → completion', async () => {
    const admin = await createAdmin(app);
    // 1 & 2: business + creator onboard; 3: admin approves creator (inside helper)
    const business = await createBusiness(app);
    const creator = await createCreator(app, admin);

    // 4: business discovers the creator via server-side search
    const search = await expectOk(call<{ items: { id: string; profileVerified: boolean }[] }>(app, 'GET', '/v1/creators?q=creator&category=food&platform=instagram&minFollowers=10000', business.token));
    const found = search.items.find((c) => c.id === creator.creatorId);
    expect(found).toBeDefined();
    const profile = await expectOk(call<{ packages: { id: string; price: number }[]; socialAccounts: { source: string }[] }>(app, 'GET', `/v1/creators/${creator.creatorId}`, business.token));
    expect(profile.packages[0]!.price).toBe(120000);
    expect(profile.socialAccounts[0]!.source).toBe('creator_submitted');

    // 5: business sends an offer (no charge)
    let deal = await expectOk(call<DealDetailDTO>(app, 'POST', '/v1/offers', business.token, { creatorId: creator.creatorId, terms: terms({ packageId: creator.packageId, price: 100000 }) }));
    expect(deal.status).toBe('offer_sent');
    expect(deal.payment).toBeNull();

    // 6: creator sees net payout and counters
    const creatorView = await getDeal(app, creator.token, deal.id);
    expect(creatorView.activeOffer!.quote.creatorPayout).toBe(92000);
    deal = await expectOk(call<DealDetailDTO>(app, 'POST', `/v1/deals/${deal.id}/counter`, creator.token, { offerVersionId: deal.activeOffer!.id, terms: terms({ packageId: creator.packageId, price: 120000 }) }));
    expect(deal.status).toBe('counter_offered');

    // 7: business accepts the same final terms
    deal = await expectOk(call<DealDetailDTO>(app, 'POST', `/v1/deals/${deal.id}/accept`, business.token, { offerVersionId: deal.activeOffer!.id }));
    expect(deal.status).toBe('accepted_pending_payment');
    expect(deal.agreedTerms!.price).toBe(120000);
    expect(deal.offerVersions.map((v) => v.status)).toEqual(['accepted', 'superseded']);

    // 8 & 9: sandbox checkout, confirmed only by the verified webhook
    const checkout = await expectOk(call<{ quote: { businessTotal: number; businessFee: number; creatorFee: number; creatorPayout: number } }>(app, 'GET', `/v1/deals/${deal.id}/checkout`, business.token));
    expect(checkout.quote).toMatchObject({ businessFee: 0, creatorFee: 9600, businessTotal: 120000, creatorPayout: 110400 });
    await payDeal(app, business, deal.id);
    deal = await getDeal(app, business.token, deal.id);
    expect(deal.status).toBe('payment_funded');
    expect(deal.payment!.status).toBe('succeeded');

    // 10: creator uploads content (immutable version 1)
    const file = await upload(app, creator.token, 'content', { mime: 'video/mp4', bytes: MP4, dealId: deal.id });
    expect(file.status).toBe(200);
    deal = await expectOk(call<DealDetailDTO>(app, 'POST', `/v1/deals/${deal.id}/submissions`, creator.token, { uploadIds: [file.uploadId], platform: 'instagram', caption: 'New menu @palmandbean #dubaieats #ad', durationSeconds: 28 }));
    expect(deal.status).toBe('business_review');
    expect(deal.checklist.map((c) => c.key)).toContain('disclosure');

    // 11: business requests changes, creator resubmits, business approves
    deal = await expectOk(call<DealDetailDTO>(app, 'POST', `/v1/deals/${deal.id}/review`, business.token, { decision: 'request_changes', submissionId: deal.submissions[0]!.id, failedItems: ['hashtags'], comment: 'Please add the hashtag at the start.', checklist: {} }));
    expect(deal.status).toBe('changes_requested');
    const file2 = await upload(app, creator.token, 'content', { mime: 'video/mp4', bytes: MP4, dealId: deal.id });
    deal = await expectOk(call<DealDetailDTO>(app, 'POST', `/v1/deals/${deal.id}/submissions`, creator.token, { uploadIds: [file2.uploadId], platform: 'instagram', caption: '#dubaieats New menu @palmandbean #ad' }));
    expect(deal.submissions.map((s) => s.version)).toEqual([2, 1]);
    deal = await expectOk(call<DealDetailDTO>(app, 'POST', `/v1/deals/${deal.id}/review`, business.token, { decision: 'approve', submissionId: deal.submissions[0]!.id, checklist: { format: true } }));
    expect(deal.status).toBe('awaiting_live_post');

    // 12: creator submits live post URL with evidence; business confirms
    const ev = await upload(app, creator.token, 'post_evidence', { dealId: deal.id });
    deal = await expectOk(call<DealDetailDTO>(app, 'POST', `/v1/deals/${deal.id}/post-links`, creator.token, { url: 'https://instagram.com/p/abc123', platform: 'instagram', evidenceUploadIds: [ev.uploadId] }));
    expect(deal.status).toBe('live_post_submitted');
    deal = await expectOk(call<DealDetailDTO>(app, 'POST', `/v1/deals/${deal.id}/post-links/review`, business.token, { postLinkId: deal.postLinks[0]!.id, decision: 'confirm' }));
    // Confirmed live post: earnings enter the one-day cash-out hold.
    expect(deal.status).toBe('payout_pending');
    expect(deal.payoutAvailableAt).not.toBeNull();

    // creator-submitted stats with evidence
    const mev = await upload(app, creator.token, 'metrics_evidence', { dealId: deal.id });
    deal = await expectOk(call<DealDetailDTO>(app, 'POST', `/v1/deals/${deal.id}/metrics`, creator.token, { views: 12480, likes: 1036, comments: 87, saves: 214, promoCodeUses: 18, linkClicks: 342, evidenceUploadIds: [mev.uploadId] }));
    expect(deal.metrics[0]!.source).toBe('creator_submitted');
    // The business's results screen lists this influencer with the post's numbers and what it cost.
    const stats = await expectOk(call<StatsDTO>(app, 'GET', '/v1/stats', business.token));
    expect(stats.performers).toHaveLength(1);
    expect(stats.performers[0]).toMatchObject({ id: creator.creatorId, posts: 1, views: 12480, likes: 1036, amount: 120000, engagementBps: Math.round(((1036 + 87 + 214) * 10000) / 12480), costPerThousandViews: Math.round((120000 * 1000) / 12480) });
    expect(stats.performers[0]!.items[0]).toMatchObject({ reference: deal.reference, postUrl: 'https://instagram.com/p/abc123', source: 'creator_submitted', linkClicks: 342 });

    // 13 & 14: admin reviews and initiates payout (sandbox); provider confirms via webhook
    const adminView = await expectOk(call<{ deal: DealDetailDTO }>(app, 'GET', `/v1/admin/deals/${deal.id}`, admin.token));
    expect(adminView.deal.status).toBe('payout_pending');
    const payout = await expectOk(call<{ payoutId: string; status: string }>(app, 'POST', `/v1/admin/deals/${deal.id}/payout`, admin.token, { reason: 'Release conditions met', confirm: true }));
    expect(payout.status).toBe('processing');
    deal = await getDeal(app, creator.token, deal.id);
    expect(deal.status).toBe('payout_processing');
    await expectOk(call(app, 'POST', `/v1/admin/sandbox/payouts/${payout.payoutId}/settle`, admin.token, { outcome: 'paid' }));

    // 15: both sides see accurate status and history
    const bizFinal = await getDeal(app, business.token, deal.id);
    const creFinal = await getDeal(app, creator.token, deal.id);
    expect(bizFinal.status).toBe('completed');
    expect(creFinal.status).toBe('completed');
    expect(creFinal.payout!.status).toBe('paid');
    expect(creFinal.timeline.every((s) => s.state === 'done')).toBe(true);
    const activity = await expectOk(call<{ toStatus: string | null }[]>(app, 'GET', `/v1/deals/${deal.id}/activity`, business.token));
    expect(activity.map((a) => a.toStatus)).toContain('payment_funded');

    const ledger = await app.ctx.db.sql.many<{ account: string; direction: string; amount: number }>(`SELECT account, direction, amount FROM ledger_entries WHERE deal_id=$1 ORDER BY created_at`, [deal.id]);
    expect(ledger).toEqual(
      expect.arrayContaining([
        { account: 'business_payment', direction: 'debit', amount: 120000 },
        { account: 'platform_revenue', direction: 'credit', amount: 9600 },
        { account: 'creator_payable', direction: 'credit', amount: 110400 },
        { account: 'creator_paid', direction: 'credit', amount: 110400 },
      ]),
    );
    const earnings = await expectOk(call<{ paidAmount: number }>(app, 'GET', '/v1/earnings', creator.token));
    expect(earnings.paidAmount).toBe(110400);

    // ratings after completion
    await expectOk(call(app, 'POST', `/v1/deals/${deal.id}/rating`, business.token, { stars: 5, comment: 'Great work' }));
    const pub = await expectOk(call<{ rating: { count: number } }>(app, 'GET', `/v1/creators/${creator.creatorId}`, business.token));
    expect(pub.rating.count).toBe(1);
  });

  it('UGC-only deals complete on approved asset delivery without a public post', async () => {
    const admin = await createAdmin(app);
    const business = await createBusiness(app);
    const creator = await createCreator(app, admin, { deliveryMode: 'ugc_only' });
    let deal = await agreedDeal(app, business, creator, { deliveryMode: 'ugc_only' });
    await payDeal(app, business, deal.id);
    const f = await upload(app, creator.token, 'content', { mime: 'video/mp4', bytes: MP4, dealId: deal.id });
    deal = await expectOk(call<DealDetailDTO>(app, 'POST', `/v1/deals/${deal.id}/submissions`, creator.token, { uploadIds: [f.uploadId], platform: 'instagram' }));
    deal = await expectOk(call<DealDetailDTO>(app, 'POST', `/v1/deals/${deal.id}/review`, business.token, { decision: 'approve', submissionId: deal.submissions[0]!.id, checklist: {} }));
    expect(deal.status).toBe('payout_pending');
    const post = await call(app, 'POST', `/v1/deals/${deal.id}/post-links`, creator.token, { url: 'https://instagram.com/p/x', platform: 'instagram' });
    expect(post.status).toBe(409);
    const payout = await expectOk(call<{ status: string }>(app, 'POST', `/v1/admin/deals/${deal.id}/payout`, admin.token, { reason: 'UGC delivered', confirm: true }));
    expect(payout.status).toBe('processing');
  });
});
