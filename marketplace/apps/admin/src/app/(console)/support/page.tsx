import Link from 'next/link';
import type { Metadata } from 'next';
import { Card, EmptyState, ErrorState, PageHeader, StatusChip, TableCard, Tabs } from '@/components/ui';
import type { TicketRow } from '@/lib/admin-types';
import { fmtDateTime, humanize, qs } from '@/lib/format';
import { apiGet } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Support' };
const STATUSES = ['open', 'escalated', 'pending_user', 'closed'] as const;

export default async function SupportPage({ searchParams }: { searchParams: Promise<{ status?: string; mine?: string; category?: string }> }) {
  const sp = await searchParams;
  const status = STATUSES.find((s) => s === sp.status);
  const mine = sp.mine === '1';
  const category = sp.category === 'privacy' ? 'privacy' : undefined;
  const res = await apiGet<{ items: TicketRow[] }>(`/v1/admin/support/tickets${qs({ status, mine: mine || undefined, category })}`);
  return (
    <>
      <PageHeader title="Support" description="Tickets from businesses and creators. Escalated tickets are listed first." />
      <Tabs
        label="Ticket filter"
        current={category ? 'privacy' : mine ? 'mine' : (status ?? 'all')}
        items={[
          { value: 'all', label: 'All', href: '/support' },
          { value: 'mine', label: 'Assigned to me', href: '/support?mine=1' },
          { value: 'privacy', label: 'Personal data requests', href: '/support?category=privacy' },
          ...STATUSES.map((s) => ({ value: s, label: humanize(s), href: `/support?status=${s}` })),
        ]}
      />
      {!res.ok ? (
        <ErrorState error={res.error} status={res.status} />
      ) : res.data.items.length === 0 ? (
        <Card>
          <EmptyState title="No tickets here">New tickets appear when a business or creator contacts support from the app.</EmptyState>
        </Card>
      ) : (
        <TableCard>
          <table className="dt">
            <thead>
              <tr>
                <th>Ticket</th>
                <th>Subject</th>
                <th>Category</th>
                <th>Status</th>
                <th>Requester</th>
                <th>Assignee</th>
                <th>Updated</th>
              </tr>
            </thead>
            <tbody>
              {res.data.items.map((t) => (
                <tr key={t.id}>
                  <td><Link className="link" href={`/support/${t.id}`}>{t.reference}</Link></td>
                  <td className="max-w-[320px] truncate">{t.subject}</td>
                  <td>{humanize(t.category)}</td>
                  <td><StatusChip status={t.status} /></td>
                  <td>
                    {t.requester.name}
                    <div className="text-[12px] text-muted">{t.requester.email}</div>
                  </td>
                  <td className={t.assignee ? '' : 'text-muted'}>{t.assignee?.name ?? 'Unassigned'}</td>
                  <td className="whitespace-nowrap text-muted">{fmtDateTime(t.updatedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableCard>
      )}
    </>
  );
}
