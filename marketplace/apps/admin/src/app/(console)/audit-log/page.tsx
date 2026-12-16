import Link from 'next/link';
import type { Metadata } from 'next';
import type { AuditLogRow, Page } from '@cm/shared';
import { FilterForm, FilterInput } from '@/components/filters';
import { EmptyState, ErrorState, PageHeader, Pagination, TableCard } from '@/components/ui';
import { fmtDateTime, humanize, qs, shortId } from '@/lib/format';
import { apiGet } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Audit log' };
const LIMIT = 50;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function subjectHref(type: string, id: string | null): string | null {
  if (!id) return null;
  switch (type) {
    case 'deal':
      return `/deals/${id}`;
    case 'dispute':
      return `/disputes/${id}`;
    case 'payment':
      return `/payments/${id}`;
    case 'user':
      return `/users/${id}`;
    case 'support_ticket':
      return `/support/${id}`;
    default:
      return null;
  }
}

export default async function AuditLogPage({ searchParams }: { searchParams: Promise<{ action?: string; subjectId?: string; actorId?: string; cursor?: string }> }) {
  const sp = await searchParams;
  const action = sp.action?.trim().slice(0, 80) || undefined;
  const subjectId = sp.subjectId && UUID.test(sp.subjectId.trim()) ? sp.subjectId.trim() : undefined;
  const actorId = sp.actorId && UUID.test(sp.actorId.trim()) ? sp.actorId.trim() : undefined;
  const invalidId = (sp.subjectId && !subjectId) || (sp.actorId && !actorId);
  const cursor = Math.max(0, Number(sp.cursor) || 0);
  const res = await apiGet<Page<AuditLogRow>>(`/v1/admin/audit-logs${qs({ action, subjectId, actorId, cursor, limit: LIMIT })}`);
  const base = { action, subjectId, actorId };
  return (
    <>
      <PageHeader title="Audit log" description="Every privileged action, sign-in and sensitive document view. Entries cannot be edited or deleted." />
      {!res.ok ? (
        <ErrorState error={res.error} status={res.status} />
      ) : (
        <TableCard
          toolbar={
            <FilterForm action="/audit-log" resetHref="/audit-log">
              <FilterInput name="action" label="Action starts with" value={action} placeholder="e.g. dispute. or payout" width="w-56" />
              <FilterInput name="subjectId" label="Subject ID" value={sp.subjectId} placeholder="UUID" width="w-72" />
              <FilterInput name="actorId" label="Actor ID" value={sp.actorId} placeholder="UUID" width="w-72" />
              {invalidId && <p className="w-full text-[12px] text-danger">IDs must be full UUIDs; the invalid filter was ignored.</p>}
            </FilterForm>
          }
          footer={
            <Pagination
              summary={`Showing ${res.data.items.length ? cursor + 1 : 0}–${cursor + res.data.items.length}`}
              prevHref={cursor > 0 ? `/audit-log${qs({ ...base, cursor: Math.max(0, cursor - LIMIT) })}` : null}
              nextHref={res.data.nextCursor !== null ? `/audit-log${qs({ ...base, cursor: res.data.nextCursor })}` : null}
            />
          }
        >
          {res.data.items.length === 0 ? (
            <EmptyState title="No entries match these filters" />
          ) : (
            <table className="dt">
              <thead>
                <tr>
                  <th>Time (UAE)</th>
                  <th>Action</th>
                  <th>Actor</th>
                  <th>Subject</th>
                  <th>Details</th>
                  <th>IP</th>
                </tr>
              </thead>
              <tbody>
                {res.data.items.map((a) => {
                  const href = subjectHref(a.subjectType, a.subjectId);
                  const meta = a.metadata && Object.keys(a.metadata).length ? a.metadata : null;
                  return (
                    <tr key={a.id} className="align-top">
                      <td className="whitespace-nowrap text-muted">{fmtDateTime(a.createdAt)}</td>
                      <td>
                        <Link href={`/audit-log?action=${encodeURIComponent(a.action)}`} className="font-mono text-[12px] font-semibold text-navy-900 hover:underline">
                          {a.action}
                        </Link>
                      </td>
                      <td>
                        {a.actorId ? (
                          <Link href={`/audit-log?actorId=${a.actorId}`} className="block max-w-[220px] truncate hover:underline" title={a.actorEmail ?? undefined}>
                            {a.actorEmail ?? shortId(a.actorId)}
                          </Link>
                        ) : (
                          'System'
                        )}
                        <div className="text-[11.5px] text-muted">{humanize(a.actorRole)}</div>
                      </td>
                      <td>
                        <span className="text-muted">{humanize(a.subjectType)}</span>{' '}
                        {a.subjectId &&
                          (href ? (
                            <Link href={href} className="link font-mono text-[12px]">
                              {shortId(a.subjectId)}
                            </Link>
                          ) : (
                            <span className="font-mono text-[12px]">{shortId(a.subjectId)}</span>
                          ))}
                        {a.subjectId && (
                          <Link href={`/audit-log?subjectId=${a.subjectId}`} className="ms-2 text-[11.5px] text-muted hover:underline">
                            history
                          </Link>
                        )}
                      </td>
                      <td className="max-w-[280px]">
                        {meta ? (
                          <details>
                            <summary className="block max-w-[260px] cursor-pointer truncate text-[12px] text-muted">{summarize(meta)}</summary>
                            <pre className="mt-1 max-h-60 overflow-auto rounded-[8px] bg-cream-50 p-2 font-mono text-[11px] leading-snug whitespace-pre-wrap">{JSON.stringify(meta, null, 2)}</pre>
                          </details>
                        ) : (
                          <span className="text-muted">—</span>
                        )}
                      </td>
                      <td className="font-mono text-[11.5px] text-muted">{a.ip ?? '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </TableCard>
      )}
    </>
  );
}

function summarize(meta: Record<string, unknown>): string {
  if (typeof meta.reason === 'string') return `Reason: ${meta.reason}`;
  return Object.entries(meta)
    .slice(0, 3)
    .map(([k, v]) => `${k}: ${typeof v === 'object' ? '…' : String(v)}`)
    .join(' · ');
}
