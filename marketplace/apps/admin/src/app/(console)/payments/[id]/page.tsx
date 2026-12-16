import Link from 'next/link';
import type { Metadata } from 'next';
import { ConfirmAction } from '@/components/actions';
import { QuoteBreakdown } from '@/components/deal-sections';
import { RefundForm } from '@/components/money-forms';
import { Card, DealStatusChip, ErrorState, KV, PageHeader, SampleBadge, StatusChip } from '@/components/ui';
import type { AdminDealResponse, PaymentDetailResponse } from '@/lib/admin-types';
import { fmtDateTime, humanize, money, shortId } from '@/lib/format';
import { apiGet } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Payment' };

export default async function PaymentDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const res = await apiGet<PaymentDetailResponse>(`/v1/admin/payments/${encodeURIComponent(id)}`);
  if (!res.ok) {
    return (
      <>
        <PageHeader title="Payment" back={{ href: '/payments', label: 'Payments' }} />
        <ErrorState error={res.error} status={res.status} />
      </>
    );
  }
  const p = res.data;
  // The payment detail endpoint has no amount/status; the deal carries the current payment row.
  const dealRes = await apiGet<AdminDealResponse>(`/v1/admin/deals/${p.dealId}`);
  const deal = dealRes.ok ? dealRes.data.deal : null;
  const payment = deal?.payment && deal.payment.id === p.id ? deal.payment : null;

  return (
    <>
      <PageHeader
        back={{ href: '/payments', label: 'Payments' }}
        title={
          <span className="inline-flex flex-wrap items-center gap-2.5">
            Payment <span className="font-mono text-[18px]">{shortId(p.id)}</span>
            {payment && <StatusChip status={payment.status} />}
            {deal && <SampleBadge show={deal.isDemo} />}
          </span>
        }
        description={deal ? `${deal.reference} · ${deal.business.name} with ${deal.creator.name}` : `Deal ${shortId(p.dealId)}`}
        actions={
          <>
            <ConfirmAction
              label="Reconcile with provider"
              icon="refresh"
              title="Reconcile payment with provider"
              consequence="Fetches the latest status from the payment provider and applies it if it differs. Amounts are never edited by hand."
              confirmLabel="Reconcile now"
              path={`/v1/admin/payments/${p.id}/reconcile`}
              reason="none"
              permission="finance.view"
              successMessage="Reconciled"
            />
            {payment && deal && (
              <RefundForm paymentId={p.id} charged={payment.amount} refunded={payment.refundedAmount} paymentStatus={payment.status} dealStatus={deal.status} dealReference={deal.reference} />
            )}
          </>
        }
      />

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 space-y-5">
          <Card title="Status history" id="attempts" bodyClassName="p-0">
            {p.attempts.length === 0 ? (
              <p className="px-4 py-4 text-[13px] text-muted">No status changes recorded.</p>
            ) : (
              <table className="dt">
                <thead>
                  <tr>
                    <th>Internal status</th>
                    <th>Provider status</th>
                    <th>Source</th>
                    <th>Detail</th>
                    <th>Recorded</th>
                  </tr>
                </thead>
                <tbody>
                  {p.attempts.map((a, i) => (
                    <tr key={i}>
                      <td><StatusChip status={a.status} /></td>
                      <td className="text-muted">{a.provider_status ? humanize(a.provider_status) : '—'}</td>
                      <td>{humanize(a.source)}</td>
                      <td className="max-w-[280px] truncate font-mono text-[11.5px] text-muted">{Object.keys(a.detail ?? {}).length ? JSON.stringify(a.detail) : '—'}</td>
                      <td className="whitespace-nowrap text-muted">{fmtDateTime(a.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>

          <Card title="Provider webhooks" id="events" bodyClassName="p-0">
            {p.events.length === 0 ? (
              <p className="px-4 py-4 text-[13px] text-muted">No webhooks received for this payment.</p>
            ) : (
              <table className="dt">
                <thead>
                  <tr>
                    <th>Event</th>
                    <th>Type</th>
                    <th>Status</th>
                    <th>Signature</th>
                    <th className="num">Attempts</th>
                    <th>Received</th>
                    <th>Error</th>
                  </tr>
                </thead>
                <tbody>
                  {p.events.map((e) => (
                    <tr key={e.event_id}>
                      <td className="font-mono text-[11.5px]">{e.event_id}</td>
                      <td>{e.type}</td>
                      <td><StatusChip status={e.status} /></td>
                      <td>{e.signature_valid ? 'Valid' : <span className="font-semibold text-danger">Invalid</span>}</td>
                      <td className="num">{e.attempts}</td>
                      <td className="whitespace-nowrap text-muted">{fmtDateTime(e.received_at)}</td>
                      <td className="text-danger">{e.error ?? ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>

          <Card title="Refunds" id="refunds" bodyClassName="p-0">
            {p.refunds.length === 0 ? (
              <p className="px-4 py-4 text-[13px] text-muted">No refunds.</p>
            ) : (
              <table className="dt">
                <thead>
                  <tr>
                    <th>Refund</th>
                    <th className="num">Amount</th>
                    <th>Status</th>
                    <th>Reason</th>
                    <th>Requested</th>
                  </tr>
                </thead>
                <tbody>
                  {p.refunds.map((r) => (
                    <tr key={r.id}>
                      <td className="font-mono text-[12px]">{shortId(r.id)}</td>
                      <td className="num">{money(r.amount)}</td>
                      <td><StatusChip status={r.status} /></td>
                      <td className="wrap min-w-[200px]">{r.reason}</td>
                      <td className="whitespace-nowrap text-muted">{fmtDateTime(r.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
        </div>

        <aside className="space-y-5">
          <Card title="Summary" id="summary">
            <KV
              items={[
                ['Internal status', payment ? <StatusChip key="s" status={payment.status} /> : '—'],
                ['Provider status', payment?.providerStatus ? humanize(payment.providerStatus) : '—'],
                ['Provider', payment ? (payment.provider === 'mock' ? 'Sandbox provider' : payment.provider) : '—'],
                ['Charged', payment ? money(payment.amount) : '—'],
                ['Refunded', payment ? money(payment.refundedAmount) : '—'],
                ['Currency', payment?.currency ?? '—'],
                ['Created', fmtDateTime(payment?.createdAt)],
                ['Deal', deal ? <Link key="d" className="link" href={`/deals/${deal.id}`}>{deal.reference}</Link> : '—'],
                ['Deal status', deal ? <DealStatusChip key="ds" status={deal.status} /> : '—'],
                ['Payout', deal?.payout ? <StatusChip key="po" status={deal.payout.status} /> : 'None'],
              ]}
            />
            {!payment && <p className="mt-3 text-[12px] text-muted">This is not the deal&apos;s current payment, so live amounts are not shown.</p>}
          </Card>
          {p.quote && (
            <Card title="Fee calculation" id="quote">
              <QuoteBreakdown quote={p.quote} />
            </Card>
          )}
        </aside>
      </div>
    </>
  );
}
