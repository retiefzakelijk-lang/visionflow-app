import Link from 'next/link';
import type { Metadata } from 'next';
import { Card, EmptyState, ErrorState, PageHeader, StatusChip, TableCard, Tabs } from '@/components/ui';
import type { DisputeRow } from '@/lib/admin-types';
import { fmtDateTime, humanize, qs } from '@/lib/format';
import { apiGet } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Disputes' };
const STATUSES = ['open', 'under_review', 'resolved'] as const;

export default async function DisputesPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const sp = await searchParams;
  const status = STATUSES.find((s) => s === sp.status);
  const res = await apiGet<{ items: DisputeRow[] }>(`/v1/admin/disputes${qs({ status })}`);
  return (
    <>
      <PageHeader title="Disputes" description="Automated payouts stay frozen while a dispute is open. A person decides every outcome." />
      <Tabs
        label="Dispute status"
        current={status ?? 'all'}
        items={[{ value: 'all', label: 'All', href: '/disputes' }, ...STATUSES.map((s) => ({ value: s, label: humanize(s), href: `/disputes?status=${s}` }))]}
      />
      {!res.ok ? (
        <ErrorState error={res.error} status={res.status} />
      ) : res.data.items.length === 0 ? (
        <Card>
          <EmptyState title="No disputes here">{status ? `There are no ${humanize(status).toLowerCase()} disputes.` : 'No disputes have been opened.'}</EmptyState>
        </Card>
      ) : (
        <TableCard>
          <table className="dt">
            <thead>
              <tr>
                <th>Deal</th>
                <th>Status</th>
                <th>Reason</th>
                <th>Opened by</th>
                <th>Business</th>
                <th>Creator</th>
                <th>Owner</th>
                <th>Outcome</th>
                <th>Opened</th>
              </tr>
            </thead>
            <tbody>
              {res.data.items.map((d) => (
                <tr key={d.id}>
                  <td>
                    <Link href={`/disputes/${d.id}`} className="link">
                      {d.dealReference}
                    </Link>
                  </td>
                  <td><StatusChip status={d.status} /></td>
                  <td>{humanize(d.reason)}</td>
                  <td>{humanize(d.openedByRole)}</td>
                  <td>{d.businessName}</td>
                  <td>{d.creatorName}</td>
                  <td className={d.adminOwner ? '' : 'text-muted'}>{d.adminOwner ?? 'Unassigned'}</td>
                  <td>{d.outcome ? humanize(d.outcome) : '—'}</td>
                  <td className="whitespace-nowrap text-muted">{fmtDateTime(d.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableCard>
      )}
    </>
  );
}
