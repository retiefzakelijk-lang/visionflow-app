import type { Metadata } from 'next';
import { EmptyState, ErrorState, PageHeader, StatusChip, TableCard } from '@/components/ui';
import type { ProviderEventRow } from '@/lib/admin-types';
import { fmtDateTime } from '@/lib/format';
import { apiGet } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Provider events' };

export default async function ProviderEventsPage() {
  const res = await apiGet<{ items: ProviderEventRow[] }>('/v1/admin/provider-events');
  return (
    <>
      <PageHeader title="Provider events" description="Webhooks received from the payment provider (latest 200). Payment and payout statuses change only from events with a valid signature." />
      {!res.ok ? (
        <ErrorState error={res.error} status={res.status} />
      ) : (
        <TableCard>
          {res.data.items.length === 0 ? (
            <EmptyState title="No webhooks received yet" />
          ) : (
            <table className="dt">
              <thead>
                <tr>
                  <th>Received</th>
                  <th>Provider</th>
                  <th>Type</th>
                  <th>Event ID</th>
                  <th>Status</th>
                  <th>Signature</th>
                  <th className="num">Attempts</th>
                  <th>Processed</th>
                  <th>Error</th>
                </tr>
              </thead>
              <tbody>
                {res.data.items.map((e) => (
                  <tr key={e.id}>
                    <td className="whitespace-nowrap text-muted">{fmtDateTime(e.received_at)}</td>
                    <td>{e.provider === 'mock' ? 'Sandbox' : e.provider}</td>
                    <td className="font-medium">{e.type}</td>
                    <td className="font-mono text-[11.5px] text-muted">{e.event_id}</td>
                    <td><StatusChip status={e.status} /></td>
                    <td>{e.signature_valid ? 'Valid' : <span className="font-semibold text-danger">Invalid</span>}</td>
                    <td className="num">{e.attempts}</td>
                    <td className="whitespace-nowrap text-muted">{fmtDateTime(e.processed_at)}</td>
                    <td className="max-w-[240px] truncate text-danger" title={e.error ?? undefined}>{e.error ?? ''}</td>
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
