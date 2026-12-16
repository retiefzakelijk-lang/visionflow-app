import Link from 'next/link';
import type { Metadata } from 'next';
import { PAYMENT_STATUSES, type AdminPaymentRow, type Page } from '@cm/shared';
import { FilterForm, FilterSelect } from '@/components/filters';
import { EmptyState, ErrorState, Mono, PageHeader, Pagination, StatusChip, TableCard, Tabs } from '@/components/ui';
import { fmtDateTime, humanize, money, qs, shortId } from '@/lib/format';
import { apiGet } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Payments' };
const LIMIT = 25;

export default async function PaymentsPage({ searchParams }: { searchParams: Promise<{ status?: string; attention?: string; cursor?: string }> }) {
  const sp = await searchParams;
  const attention = sp.attention === '1' || sp.attention === 'true';
  const status = (PAYMENT_STATUSES as readonly string[]).includes(sp.status ?? '') ? sp.status : undefined;
  const cursor = Math.max(0, Number(sp.cursor) || 0);
  const res = await apiGet<Page<AdminPaymentRow> & { mode: string }>(`/v1/admin/payments${qs({ status, attention: attention || undefined, cursor, limit: LIMIT })}`);
  const base = { status, attention: attention ? 1 : undefined };

  return (
    <>
      <PageHeader
        title="Payments"
        description="Card payments (AED) taken through the payment provider. Statuses change only after a verified provider webhook. Historic amounts cannot be edited here."
      />
      <Tabs
        label="Payment view"
        current={attention ? 'attention' : 'all'}
        items={[
          { value: 'all', label: 'All payments', href: '/payments' },
          { value: 'attention', label: 'Needs attention', href: '/payments?attention=1' },
        ]}
      />
      {!res.ok ? (
        <ErrorState error={res.error} status={res.status} />
      ) : (
        <TableCard
          toolbar={
            <FilterForm action="/payments" resetHref={attention ? '/payments?attention=1' : '/payments'}>
              {attention && <input type="hidden" name="attention" value="1" />}
              <FilterSelect name="status" label="Internal status" value={status} options={PAYMENT_STATUSES.map((s) => ({ value: s, label: humanize(s) }))} allLabel="All statuses" />
            </FilterForm>
          }
          footer={
            <Pagination
              summary={`Showing ${res.data.items.length ? cursor + 1 : 0}–${cursor + res.data.items.length}`}
              prevHref={cursor > 0 ? `/payments${qs({ ...base, cursor: Math.max(0, cursor - LIMIT) })}` : null}
              nextHref={res.data.nextCursor !== null ? `/payments${qs({ ...base, cursor: res.data.nextCursor })}` : null}
            />
          }
        >
          {res.data.items.length === 0 ? (
            <EmptyState title={attention ? 'Nothing needs attention' : 'No payments match'}>
              {attention ? 'No stuck checkouts, failed webhooks or payments on cancelled deals.' : 'Try another status.'}
            </EmptyState>
          ) : (
            <table className="dt">
              <thead>
                <tr>
                  <th>Payment</th>
                  <th>Deal</th>
                  <th>Provider</th>
                  <th className="num">Amount</th>
                  <th className="num">Fee</th>
                  <th>Provider status</th>
                  <th>Internal status</th>
                  <th>Webhook</th>
                  <th className="num">Refunded</th>
                  <th>Payout</th>
                  <th>Created</th>
                </tr>
              </thead>
              <tbody>
                {res.data.items.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <Link href={`/payments/${p.id}`} className="link font-mono text-[12px]">
                        {shortId(p.id)}
                      </Link>
                      <div><Mono>{p.providerReference ?? '—'}</Mono></div>
                    </td>
                    <td>
                      <Link href={`/deals/${p.dealId}`} className="link">
                        {p.dealReference}
                      </Link>
                    </td>
                    <td>{p.provider === 'mock' ? 'Sandbox' : p.provider}</td>
                    <td className="num">{money(p.amount)}</td>
                    <td className="num">{money(p.fee)}</td>
                    <td className="text-muted">{p.providerStatus ? humanize(p.providerStatus) : '—'}</td>
                    <td><StatusChip status={p.status} /></td>
                    <td><StatusChip status={p.webhookStatus === 'none' ? null : p.webhookStatus} /></td>
                    <td className="num">{p.refundedAmount ? money(p.refundedAmount) : '—'}</td>
                    <td>{p.payoutStatus ? <StatusChip status={p.payoutStatus} /> : <span className="text-muted">—</span>}</td>
                    <td className="whitespace-nowrap text-muted">{fmtDateTime(p.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </TableCard>
      )}
    </>
  );
}
