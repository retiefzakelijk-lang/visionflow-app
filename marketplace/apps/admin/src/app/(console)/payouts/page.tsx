import Link from 'next/link';
import type { Metadata } from 'next';
import { SandboxPayoutControls } from '@/components/sandbox-payout';
import { Card, DealStatusChip, EmptyState, ErrorState, Mono, PageHeader, StatusChip, TableCard } from '@/components/ui';
import type { PayoutsResponse } from '@/lib/admin-types';
import { fmtDateTime, humanize, money } from '@/lib/format';
import { apiGet } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Payouts' };

export default async function PayoutsPage() {
  const res = await apiGet<PayoutsResponse>('/v1/admin/payouts');
  return (
    <>
      <PageHeader title="Payouts" description="Payouts to creators are created only by an explicit, permissioned action on a deal, and settle when the provider confirms them." />
      {!res.ok ? (
        <ErrorState error={res.error} status={res.status} />
      ) : (
        <div className="space-y-6">
          <Card title={`Ready for release check (${res.data.readyForRelease.length})`} id="ready" bodyClassName="p-0">
            {res.data.readyForRelease.length === 0 ? (
              <EmptyState title="No deals are waiting for payout">Deals appear here once content is approved (UGC) or the live post is confirmed.</EmptyState>
            ) : (
              <table className="dt">
                <thead>
                  <tr>
                    <th>Deal</th>
                    <th>Status</th>
                    <th>Creator</th>
                    <th>Creator payout setup</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {res.data.readyForRelease.map((r) => (
                    <tr key={r.dealId}>
                      <td><Link className="link" href={`/deals/${r.dealId}`}>{r.dealReference}</Link></td>
                      <td><DealStatusChip status={r.dealStatus} /></td>
                      <td>{r.creatorName}</td>
                      <td><StatusChip status={r.payoutAccountStatus} /></td>
                      <td className="text-end">
                        <Link className="btn btn-secondary btn-sm" href={`/deals/${r.dealId}#actions`}>Review and release</Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>

          <TableCard>
            {res.data.items.length === 0 ? (
              <EmptyState title="No payouts yet" />
            ) : (
              <table className="dt">
                <caption className="sr-only">Payouts</caption>
                <thead>
                  <tr>
                    <th>Deal</th>
                    <th>Creator</th>
                    <th className="num">Amount</th>
                    <th>Status</th>
                    <th>Provider ref.</th>
                    <th>Failure</th>
                    <th>Created</th>
                    <th>Updated</th>
                  </tr>
                </thead>
                <tbody>
                  {res.data.items.map((p) => (
                    <tr key={p.id}>
                      <td><Link className="link" href={`/deals/${p.dealId}`}>{p.dealReference}</Link></td>
                      <td>{p.creatorName}</td>
                      <td className="num">{money(p.amount)}</td>
                      <td>
                        <StatusChip status={p.status} />
                        <SandboxPayoutControls payoutId={p.id} amount={p.amount} status={p.status} />
                      </td>
                      <td><Mono>{p.providerReferenceMasked ?? '—'}</Mono></td>
                      <td className="text-danger">{p.failureReason ? humanize(p.failureReason) : ''}</td>
                      <td className="whitespace-nowrap text-muted">{fmtDateTime(p.createdAt)}</td>
                      <td className="whitespace-nowrap text-muted">{fmtDateTime(p.updatedAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </TableCard>
        </div>
      )}
    </>
  );
}
