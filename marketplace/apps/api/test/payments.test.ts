import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { agreedDeal, call, createAdmin, createBusiness, createCreator, expectOk, getDeal, mock, payDeal, setupApp } from './helpers';

let app: FastifyInstance;
let admin: Awaited<ReturnType<typeof createAdmin>>;
beforeAll(async () => {
  app = await setupApp();
  admin = await createAdmin(app);
});
afterAll(async () => app?.close());

async function freshDeal(price = 120000) {
  const business = await createBusiness(app);
  const creator = await createCreator(app, admin, { price });
  const deal = await agreedDeal(app, business, creator, { price });
  return { business, creator, deal };
}

async function webhook(body: string, headers: Record<string, string>) {
  return app.inject({ method: 'POST', url: '/v1/webhooks/payments/mock', headers, payload: body });
}

describe('checkout', () => {
  it('rejects a client total that does not match the server quote', async () => {
    const { business, deal } = await freshDeal();
    const r = await call<{ error: { code: string } }>(app, 'POST', `/v1/deals/${deal.id}/checkout`, business.token, {
      expectedTotal: 1, agreeToTerms: true, idempotencyKey: randomUUID(),
    });
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('QUOTE_CHANGED');
    expect(await app.ctx.db.sql.many(`SELECT 1 FROM payments WHERE deal_id=$1`, [deal.id])).toHaveLength(0);
  });

  it('is idempotent: the same key returns the same payment and provider session', async () => {
    const { business, deal } = await freshDeal();
    const q = await expectOk(call<{ quote: { businessTotal: number } }>(app, 'GET', `/v1/deals/${deal.id}/checkout`, business.token));
    const body = { expectedTotal: q.quote.businessTotal, agreeToTerms: true, idempotencyKey: randomUUID() };
    const a = await expectOk(call<{ paymentId: string; checkoutUrl: string }>(app, 'POST', `/v1/deals/${deal.id}/checkout`, business.token, body));
    const b = await expectOk(call<{ paymentId: string; checkoutUrl: string }>(app, 'POST', `/v1/deals/${deal.id}/checkout`, business.token, body));
    expect(b.paymentId).toBe(a.paymentId);
    expect(b.checkoutUrl).toBe(a.checkoutUrl);
  });

  it('a creator cannot pay, and an unrelated business cannot see the quote', async () => {
    const { creator, deal } = await freshDeal();
    const other = await createBusiness(app);
    expect((await call(app, 'GET', `/v1/deals/${deal.id}/checkout`, creator.token)).status).toBe(403);
    expect((await call(app, 'GET', `/v1/deals/${deal.id}/checkout`, other.token)).status).toBe(404);
  });
});

describe('payment confirmation', () => {
  it('returning from checkout alone never marks the deal paid', async () => {
    const { business, deal } = await freshDeal();
    const q = await expectOk(call<{ quote: { businessTotal: number } }>(app, 'GET', `/v1/deals/${deal.id}/checkout`, business.token));
    const s = await expectOk(call<{ paymentId: string }>(app, 'POST', `/v1/deals/${deal.id}/checkout`, business.token, {
      expectedTotal: q.quote.businessTotal, agreeToTerms: true, idempotencyKey: randomUUID(),
    }));
    const ret = await expectOk(call<{ status: string }>(app, 'POST', `/v1/payments/${s.paymentId}/return`, business.token));
    expect(ret.status).not.toBe('succeeded');
    expect((await getDeal(app, business.token, deal.id)).status).not.toBe('payment_funded');
  });

  it('rejects webhooks with an invalid or missing signature', async () => {
    const { business, deal } = await freshDeal();
    const s = await payDeal(app, business, deal.id, 'cancelled');
    const ev = mock(app).buildEvent('payment.succeeded', s.providerReference, { amount: s.total, currency: 'AED' });
    const forged = await webhook(ev.body, { ...ev.headers, 'x-sandbox-signature': ev.headers['x-sandbox-signature']!.replace(/v1=(.)/, (_m, c: string) => `v1=${c === '0' ? '1' : '0'}`) });
    expect(forged.statusCode).toBe(400);
    const missing = await webhook(ev.body, { 'content-type': 'application/json' });
    expect(missing.statusCode).toBe(400);
    const stale = mock(app).sign(ev.body, Math.floor(Date.now() / 1000) - 3600);
    expect((await webhook(ev.body, { 'content-type': 'application/json', 'x-sandbox-signature': stale })).statusCode).toBe(400);
    expect((await getDeal(app, business.token, deal.id)).payment!.status).not.toBe('succeeded');
  });

  it('a valid webhook confirms payment and writes the ledger once, even when delivered twice', async () => {
    const { business, deal } = await freshDeal();
    const s = await payDeal(app, business, deal.id, 'cancelled');
    // Re-open the sandbox object and deliver a success event manually, twice.
    await app.ctx.db.sql.exec(`UPDATE sandbox_provider_objects SET status='succeeded' WHERE reference=$1`, [s.providerReference]);
    await app.ctx.db.sql.exec(`UPDATE payments SET status='checkout_created' WHERE id=$1`, [s.paymentId]).catch(() => undefined);
    const ev = mock(app).buildEvent('payment.succeeded', s.providerReference, { amount: s.total, currency: 'AED' });
    const first = await webhook(ev.body, ev.headers);
    const second = await webhook(ev.body, ev.headers);
    expect(first.statusCode).toBe(200);
    expect(second.json()).toMatchObject({ duplicate: true });
    const d = await getDeal(app, business.token, deal.id);
    expect(d.status).toBe('payment_funded');
    const ledger = await app.ctx.db.sql.many(`SELECT 1 FROM ledger_entries WHERE deal_id=$1 AND reference_type='payment'`, [deal.id]);
    expect(ledger).toHaveLength(3);
  });

  it('rejects a success event whose amount differs from the payment', async () => {
    const { business, deal } = await freshDeal();
    const s = await payDeal(app, business, deal.id, 'cancelled');
    await app.ctx.db.sql.exec(`UPDATE payments SET status='checkout_created' WHERE id=$1`, [s.paymentId]).catch(() => undefined);
    const ev = mock(app).buildEvent('payment.succeeded', s.providerReference, { amount: 100, currency: 'AED' });
    const r = await webhook(ev.body, ev.headers);
    expect(r.statusCode).toBe(500);
    expect((await getDeal(app, business.token, deal.id)).status).not.toBe('payment_funded');
    const row = await app.ctx.db.sql.one<{ status: string }>(`SELECT status FROM provider_events WHERE event_id=$1`, [JSON.parse(ev.body).id]);
    expect(row.status).toBe('failed');
  });

  it('a failed payment leaves the deal awaiting payment and allows a new attempt', async () => {
    const { business, deal } = await freshDeal();
    await payDeal(app, business, deal.id, 'failed');
    let d = await getDeal(app, business.token, deal.id);
    expect(d.status).toBe('accepted_pending_payment');
    expect(d.payment!.status).toBe('failed');
    await payDeal(app, business, deal.id, 'succeeded');
    d = await getDeal(app, business.token, deal.id);
    expect(d.status).toBe('payment_funded');
  });

  it('cannot pay twice', async () => {
    const { business, deal } = await freshDeal();
    await payDeal(app, business, deal.id);
    const r = await call<{ error: { code: string } }>(app, 'GET', `/v1/deals/${deal.id}/checkout`, business.token);
    const r2 = await call<{ error: { code: string } }>(app, 'POST', `/v1/deals/${deal.id}/checkout`, business.token, { expectedTotal: 120000, agreeToTerms: true, idempotencyKey: randomUUID() });
    expect([r.status, r2.status]).toContain(409);
  });
});

describe('refunds and payouts', () => {
  it('admin refunds are bounded, audited and recorded in the ledger', async () => {
    const { business, deal } = await freshDeal();
    const s = await payDeal(app, business, deal.id);
    const over = await call(app, 'POST', `/v1/admin/payments/${s.paymentId}/refund`, admin.token, { amount: s.total + 1, reason: 'Too much', confirm: true });
    expect(over.status).toBe(409);
    const partial = await call(app, 'POST', `/v1/admin/payments/${s.paymentId}/refund`, admin.token, { amount: 10000, reason: 'Goodwill partial refund', confirm: true });
    expect(partial.status).toBe(200);
    const ledger = await app.ctx.db.sql.many<{ account: string; amount: number }>(`SELECT account, amount FROM ledger_entries WHERE deal_id=$1 AND entry_type='refund'`, [deal.id]);
    expect(ledger.length).toBeGreaterThan(0);
    const audits = await app.ctx.db.sql.many(`SELECT 1 FROM audit_logs WHERE action LIKE 'refund.%' AND subject_id=$1`, [s.paymentId]);
    expect(audits.length).toBeGreaterThan(0);
  });

  it('a failed payout returns the deal to payout pending and can be retried', async () => {
    const { business, creator, deal } = await freshDeal();
    await payDeal(app, business, deal.id);
    await app.ctx.db.sql.exec(`UPDATE deals SET status='payout_pending' WHERE id=$1`, [deal.id]);
    const p1 = await expectOk(call<{ payoutId: string }>(app, 'POST', `/v1/admin/deals/${deal.id}/payout`, admin.token, { reason: 'Release after delivery', confirm: true }));
    await expectOk(call(app, 'POST', `/v1/admin/sandbox/payouts/${p1.payoutId}/settle`, admin.token, { outcome: 'failed' }));
    expect((await getDeal(app, creator.token, deal.id)).status).toBe('payout_pending');
    const p2 = await expectOk(call<{ payoutId: string }>(app, 'POST', `/v1/admin/deals/${deal.id}/payout`, admin.token, { reason: 'Retry after bank update', confirm: true }));
    expect(p2.payoutId).not.toBe(p1.payoutId);
    await expectOk(call(app, 'POST', `/v1/admin/sandbox/payouts/${p2.payoutId}/settle`, admin.token, { outcome: 'paid' }));
    expect((await getDeal(app, creator.token, deal.id)).status).toBe('completed');
  });

  it('payout is refused before delivery and when the creator payout account is not ready', async () => {
    const business = await createBusiness(app);
    const creator = await createCreator(app, admin, { payoutReady: false });
    const deal = await agreedDeal(app, business, creator);
    await payDeal(app, business, deal.id);
    const early = await call<{ error: { code: string } }>(app, 'POST', `/v1/admin/deals/${deal.id}/payout`, admin.token, { reason: 'Too early', confirm: true });
    expect(early.status).toBe(409);
    await app.ctx.db.sql.exec(`UPDATE deals SET status='payout_pending' WHERE id=$1`, [deal.id]);
    const notReady = await call<{ error: { code: string } }>(app, 'POST', `/v1/admin/deals/${deal.id}/payout`, admin.token, { reason: 'Account check', confirm: true });
    expect(notReady.body.error.code).toBe('PAYOUT_ACCOUNT_NOT_READY');
  });

  it('ledger and audit tables are append-only at the database level', async () => {
    await expect(app.ctx.db.sql.exec(`UPDATE ledger_entries SET amount=1`)).rejects.toThrow();
    await expect(app.ctx.db.sql.exec(`DELETE FROM audit_logs`)).rejects.toThrow();
  });
});
