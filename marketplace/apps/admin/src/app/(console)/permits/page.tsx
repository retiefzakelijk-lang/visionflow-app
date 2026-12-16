import type { Metadata } from 'next';
import { OpenPrivateFile } from '@/components/actions';
import { PermitReviewActions } from '@/components/review-actions';
import { Card, EmptyState, ErrorState, PageHeader, SampleBadge, StatusChip, TableCard, Tabs } from '@/components/ui';
import type { PermitRow } from '@/lib/admin-types';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { apiGet } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Permit review' };
const STATUSES = [
  { value: 'pending', label: 'Pending' },
  { value: 'needs_information', label: 'Needs information' },
  { value: 'verified', label: 'Verified' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'expired', label: 'Expired' },
] as const;

export default async function PermitsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const sp = await searchParams;
  const status = STATUSES.find((s) => s.value === sp.status)?.value ?? 'pending';
  const res = await apiGet<{ items: PermitRow[] }>(`/v1/admin/permits?status=${status}`);
  return (
    <>
      <PageHeader
        title="Permit review"
        description="Advertiser permit submissions. Documents are private: each view opens a short-lived link and is recorded in the audit log."
      />
      <Tabs label="Permit status" current={status} items={STATUSES.map((s) => ({ value: s.value, label: s.label, href: `/permits?status=${s.value}` }))} />
      {!res.ok ? (
        <ErrorState error={res.error} status={res.status} />
      ) : res.data.items.length === 0 ? (
        <Card>
          <EmptyState title="Nothing to review">No permit submissions are {STATUSES.find((s) => s.value === status)?.label.toLowerCase()}.</EmptyState>
        </Card>
      ) : (
        <TableCard>
          <table className="dt">
            <thead>
              <tr>
                <th>Creator</th>
                <th>Permit number</th>
                <th>Issuing authority</th>
                <th>Expires</th>
                <th>Status</th>
                <th>Submitted</th>
                <th>Document</th>
                <th>Decision</th>
              </tr>
            </thead>
            <tbody>
              {res.data.items.map((p) => (
                <tr key={p.id}>
                  <td className="wrap min-w-[180px]">
                    <div className="flex items-center gap-2 font-medium">
                      {p.creatorName} <SampleBadge show={p.isDemo} />
                    </div>
                    {p.reviewNote && <p className="text-[12px] text-muted">Note: {p.reviewNote}</p>}
                  </td>
                  <td className="font-mono text-[12px]">{p.permitNumber ?? '—'}</td>
                  <td>{p.issuingAuthority ?? '—'}</td>
                  <td className="whitespace-nowrap">{p.expiresOn ? fmtDate(p.expiresOn) : '—'}</td>
                  <td><StatusChip status={p.status} /></td>
                  <td className="whitespace-nowrap text-muted">{fmtDateTime(p.createdAt)}</td>
                  <td>{p.hasDocument ? <OpenPrivateFile path={`/v1/admin/permits/${p.id}/document`} label="View" permission="permits.review" /> : <span className="text-muted">None</span>}</td>
                  <td><PermitReviewActions id={p.id} creatorName={p.creatorName} status={p.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableCard>
      )}
    </>
  );
}
