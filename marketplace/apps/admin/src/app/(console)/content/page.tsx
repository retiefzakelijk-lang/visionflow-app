import Link from 'next/link';
import type { Metadata } from 'next';
import { PLATFORM_LABELS, type Platform } from '@cm/shared';
import { OpenPrivateFile } from '@/components/actions';
import { ContentReviewActions } from '@/components/review-actions';
import { Card, DealStatusChip, EmptyState, ErrorState, PageHeader, StatusChip, TableCard, Tabs } from '@/components/ui';
import type { ContentRow } from '@/lib/admin-types';
import { fmtDateTime, humanize } from '@/lib/format';
import { apiGet } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Content review' };
const STATUSES = ['submitted', 'in_review', 'platform_flagged', 'changes_requested', 'approved'] as const;

export default async function ContentPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const sp = await searchParams;
  const status = STATUSES.find((s) => s === sp.status);
  const res = await apiGet<{ items: ContentRow[] }>(`/v1/admin/content${status ? `?status=${status}` : ''}`);
  return (
    <>
      <PageHeader title="Content review" description="Submitted content across all deals with its review history. Files are private; opening one is recorded in the audit log." />
      <Tabs
        label="Submission status"
        current={status ?? 'all'}
        items={[{ value: 'all', label: 'All', href: '/content' }, ...STATUSES.map((s) => ({ value: s, label: humanize(s), href: `/content?status=${s}` }))]}
      />
      {!res.ok ? (
        <ErrorState error={res.error} status={res.status} />
      ) : res.data.items.length === 0 ? (
        <Card>
          <EmptyState title="No submissions here" />
        </Card>
      ) : (
        <TableCard>
          <table className="dt">
            <thead>
              <tr>
                <th>Deal</th>
                <th>Submission</th>
                <th>Deal status</th>
                <th>Business / creator</th>
                <th>Caption</th>
                <th>Flagged items</th>
                <th>Files</th>
                <th>Submitted</th>
                <th>Review</th>
              </tr>
            </thead>
            <tbody>
              {res.data.items.map((c) => (
                <tr key={c.id}>
                  <td>
                    <Link href={`/deals/${c.dealId}`} className="link">{c.dealReference}</Link>
                    <div className="text-[12px] text-muted">v{c.version} · {PLATFORM_LABELS[c.platform as Platform] ?? c.platform}</div>
                  </td>
                  <td><StatusChip status={c.status} /></td>
                  <td><DealStatusChip status={c.dealStatus} /></td>
                  <td>
                    {c.businessName}
                    <div className="text-[12px] text-muted">{c.creatorName}</div>
                  </td>
                  <td className="max-w-[180px] truncate" title={c.caption ?? undefined}>{c.caption ?? '—'}</td>
                  <td className={c.flaggedItems.length ? 'text-danger' : 'text-muted'}>{c.flaggedItems.length ? c.flaggedItems.map(humanize).join(', ') : 'None'}</td>
                  <td>
                    <div className="flex flex-wrap gap-1">
                      {c.fileIds.map((f, i) => (
                        <OpenPrivateFile key={f} path={`/v1/admin/evidence/${f}/url`} label={`File ${i + 1}`} permission="content.review" />
                      ))}
                    </div>
                  </td>
                  <td className="whitespace-nowrap text-muted">{fmtDateTime(c.createdAt)}</td>
                  <td>
                    {['submitted', 'in_review', 'platform_flagged'].includes(c.status) && !['completed', 'cancelled', 'refunded'].includes(c.dealStatus) ? (
                      <ContentReviewActions submissionId={c.id} dealReference={c.dealReference} version={c.version} canPass={c.dealStatus === 'content_submitted'} />
                    ) : (
                      <span className="text-muted">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableCard>
      )}
    </>
  );
}
