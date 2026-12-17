/**
 * SANDBOX-ONLY routes that stand in for a payment provider's hosted pages.
 * Registered only when PAYMENT_PROVIDER=mock (which loadConfig forbids in production).
 * Outcomes are delivered back to the API as signed webhooks, exactly like a real provider.
 */
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { formatAED } from '@cm/shared';
import { MockPaymentProvider } from '../providers/payments/mock';
import type { ProviderEventType } from '../providers/payments/types';
import { requireStaff } from '../server';
import { AppError, notFound } from '../lib/errors';

const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const page = (title: string, body: string) => `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
<style>
  body{margin:0;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Inter,sans-serif;background:#FAF7F0;color:#1D2935}
  .banner{background:#B7791F;color:#fff;text-align:center;padding:10px 16px;font-size:13px;font-weight:600;letter-spacing:.02em}
  main{max-width:420px;margin:32px auto;padding:0 20px}
  .card{background:#fff;border:1px solid #E8E3DA;border-radius:16px;padding:24px}
  h1{font-size:22px;margin:0 0 4px} p{color:#687581;font-size:14px;line-height:1.5}
  .amount{font-size:32px;font-weight:700;color:#102B46;margin:16px 0}
  button{width:100%;height:48px;border-radius:12px;font-size:15px;font-weight:600;cursor:pointer;margin-top:10px}
  .primary{background:#102B46;color:#fff;border:0} .secondary{background:#fff;color:#102B46;border:1px solid #E8E3DA}
  .danger{background:#fff;color:#C44747;border:1px solid #E8E3DA}
  .muted{font-size:12px;color:#687581;margin-top:16px}
</style></head><body><div class="banner">SANDBOX — no real money moves. Test payment provider only.</div><main>${body}</main></body></html>`;

export async function sandboxRoutes(app: FastifyInstance) {
  const ctx = app.ctx;
  if (!(ctx.payments instanceof MockPaymentProvider)) return;
  const mock = ctx.payments;

  /** Delivers a signed webhook to our own webhook endpoint (as the provider would over HTTPS). */
  const dispatch = async (type: ProviderEventType, reference: string, extra: Record<string, unknown> = {}) => {
    const { body, headers } = mock.buildEvent(type, reference, extra);
    const res = await app.inject({ method: 'POST', url: '/v1/webhooks/payments/mock', payload: body, headers });
    if (res.statusCode !== 200) ctx.log.warn(`Sandbox webhook delivery failed: ${res.statusCode} ${res.body}`);
    return res.statusCode;
  };

  const obj = (reference: string, kind: string) =>
    ctx.db.sql.maybe<{ reference: string; amount: number | null; currency: string | null; status: string; metadata: Record<string, string> }>(
      `SELECT * FROM sandbox_provider_objects WHERE reference=$1 AND kind=$2`,
      [reference, kind],
    );

  app.get('/sandbox/checkout/:ref', async (req, reply) => {
    const { ref } = z.object({ ref: z.string().max(100) }).parse(req.params);
    const o = await obj(ref, 'payment');
    if (!o) throw notFound('Checkout session');
    const done = o.status !== 'open';
    reply.type('text/html').send(
      page(
        'Sandbox checkout',
        `<div class="card"><h1>Sandbox checkout</h1><p>${esc(o.metadata.description)}</p>
         <div class="amount">${formatAED(o.amount ?? 0)}</div>
         ${done ? `<p>This session is already <strong>${esc(o.status)}</strong>.</p><a href="${esc(o.metadata.returnUrl)}"><button class="secondary">Return to the app</button></a>` : `
         <form method="post" action="/sandbox/checkout/${esc(ref)}/complete"><input type="hidden" name="outcome" value="succeeded"><button class="primary">Simulate successful payment</button></form>
         <form method="post" action="/sandbox/checkout/${esc(ref)}/complete"><input type="hidden" name="outcome" value="failed"><button class="danger">Simulate declined card</button></form>
         <form method="post" action="/sandbox/checkout/${esc(ref)}/complete"><input type="hidden" name="outcome" value="cancelled"><button class="secondary">Cancel and return</button></form>`}
         <p class="muted">In production this page is hosted by the approved payment provider. The app is updated only after a verified webhook arrives.</p></div>`,
      ),
    );
  });

  app.register(async (forms) => {
    forms.addContentTypeParser('application/x-www-form-urlencoded', { parseAs: 'string' }, (_req, body, done) => {
      done(null, Object.fromEntries(new URLSearchParams(body as string)));
    });

    forms.post('/sandbox/checkout/:ref/complete', async (req, reply) => {
      const { ref } = z.object({ ref: z.string().max(100) }).parse(req.params);
      const { outcome } = z.object({ outcome: z.enum(['succeeded', 'failed', 'cancelled']) }).parse(req.body);
      const o = await obj(ref, 'payment');
      if (!o) throw notFound('Checkout session');
      if (o.status === 'open') {
        await ctx.db.sql.exec(`UPDATE sandbox_provider_objects SET status=$2, updated_at=now() WHERE reference=$1`, [ref, outcome]);
        await dispatch(`payment.${outcome}` as ProviderEventType, ref, { amount: o.amount, currency: o.currency, status: outcome, failure_reason: outcome === 'failed' ? 'card_declined' : undefined });
      }
      const accept = String(req.headers.accept ?? '');
      if (accept.includes('application/json')) return { status: outcome };
      return reply.redirect(o.metadata.returnUrl ?? '/');
    });

    forms.post('/sandbox/onboarding/:ref/complete', async (req, reply) => {
      const { ref } = z.object({ ref: z.string().max(100) }).parse(req.params);
      const o = await obj(ref, 'account');
      if (!o) throw notFound('Onboarding session');
      await ctx.db.sql.exec(`UPDATE sandbox_provider_objects SET status='enabled', updated_at=now() WHERE reference=$1`, [ref]);
      await dispatch('account.updated', ref, { status: 'enabled' });
      if (String(req.headers.accept ?? '').includes('application/json')) return { status: 'enabled' };
      return reply.redirect(o.metadata.returnUrl ?? '/');
    });
  });

  app.get('/sandbox/onboarding/:ref', async (req, reply) => {
    const { ref } = z.object({ ref: z.string().max(100) }).parse(req.params);
    const o = await obj(ref, 'account');
    if (!o) throw notFound('Onboarding session');
    reply.type('text/html').send(
      page(
        'Sandbox payout setup',
        `<div class="card"><h1>Payout setup (sandbox)</h1>
         <p>A real provider would collect identity, trade licence and bank details here — never the marketplace app. Status: <strong>${esc(o.status)}</strong>.</p>
         <form method="post" action="/sandbox/onboarding/${esc(ref)}/complete"><button class="primary">Simulate completed payout setup</button></form>
         <p class="muted">UAE note: provider eligibility for individual creators must be confirmed before live payouts.</p></div>`,
      ),
    );
  });

  /** Admin-only: simulate the provider settling or failing a payout. */
  app.post('/v1/admin/sandbox/payouts/:id/settle', async (req) => {
    requireStaff(req, 'finance.payout');
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const { outcome } = z.object({ outcome: z.enum(['paid', 'failed']) }).parse(req.body);
    const payout = await ctx.db.sql.maybe<{ provider_reference: string | null; status: string }>(`SELECT provider_reference, status FROM payouts WHERE id=$1`, [id]);
    if (!payout?.provider_reference) throw notFound('Payout');
    if (payout.status !== 'processing') throw new AppError(409, 'NOT_PROCESSING', 'Only processing payouts can be settled');
    await ctx.db.sql.exec(`UPDATE sandbox_provider_objects SET status=$2, updated_at=now() WHERE reference=$1`, [payout.provider_reference, outcome]);
    const code = await dispatch(`payout.${outcome}` as ProviderEventType, payout.provider_reference, { status: outcome, failure_reason: outcome === 'failed' ? 'bank_account_rejected' : undefined });
    return { delivered: code === 200 };
  });
}
