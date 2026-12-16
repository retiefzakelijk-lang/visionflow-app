import Link from 'next/link';
import type { Metadata } from 'next';
import { DEAL_STATUSES, DEAL_STATUS_LABELS, type DealStatus, type DealSummaryDTO, type Page } from '@cm/shared';
import { FilterForm, FilterInput, FilterSelect } from '@/components/filters';
import { Avatar, DealStatusChip, EmptyState, ErrorState, PageHeader, Pagination, SampleBadge, TableCard } from '@/components/ui';
import { fmtDateTime, money, qs } from '@/lib/format';
import { apiGet } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Deals' };
const LIMIT = 25;

export default async function DealsPage({ searchParams }: { searchParams: Promise<{ status?: string; q?: string; cursor?: string }> }) {
  const sp = await searchParams;
  const status = DEAL_STATUSES.includes(sp.status as DealStatus) ? (sp.status as DealStatus) : undefined;
  const q = sp.q?.trim().slice(0, 80) || undefined;
  const cursor = Math.max(0, Number(sp.cursor) || 0);
  const res = await apiGet<Page<DealSummaryDTO>>(`/v1/admin/deals${qs({ status, q, cursor, limit: LIMIT })}`);

  return (
    <>
      <PageHeader title="Deals" description="Every collaboration on the marketplace. Open a deal to see its terms, payment, delivery and full activity history." />
      {!res.ok ? (
        <ErrorState error={res.error} status={res.status} />
      ) : (
        <TableCard
          toolbar={
            <FilterForm action="/deals" resetHref="/deals">
              <FilterSelect name="status" label="Status" value={status} options={DEAL_STATUSES.map((s) => ({ value: s, label: DEAL_STATUS_LABELS[s] }))} allLabel="All statuses" />
              <FilterInput name="q" label="Search" value={q} placeholder="Reference, business or creator" />
            </FilterForm>
          }
          footer={
            <Pagination
              summary={`Showing ${res.data.items.length ? cursor + 1 : 0}–${cursor + res.data.items.length}`}
              prevHref={cursor > 0 ? `/deals${qs({ status, q, cursor: Math.max(0, cursor - LIMIT) })}` : null}
              nextHref={res.data.nextCursor !== null ? `/deals${qs({ status, q, cursor: res.data.nextCursor })}` : null}
            />
          }
        >
          {res.data.items.length === 0 ? (
            <EmptyState title="No deals match these filters">Try another status or clear the search.</EmptyState>
          ) : (
            <table className="dt">
              <thead>
                <tr>
                  <th scope="col">Reference</th>
                  <th scope="col">Status</th>
                  <th scope="col">Next step</th>
                  <th scope="col">Business</th>
                  <th scope="col">Creator</th>
                  <th scope="col">Deliverable</th>
                  <th scope="col" className="num">Price</th>
                  <th scope="col">Deadline</th>
                  <th scope="col">Updated</th>
                </tr>
              </thead>
              <tbody>
                {res.data.items.map((d) => (
                  <tr key={d.id}>
                    <td>
                      <div className="flex items-center gap-2">
                        <Link href={`/deals/${d.id}`} className="link">
                          {d.reference}
                        </Link>
                        <SampleBadge show={d.isDemo} />
                      </div>
                    </td>
                    <td>
                      <DealStatusChip status={d.status} />
                    </td>
                    <td className="text-muted">{d.nextStep}</td>
                    <td>{d.business?.name ?? '—'}</td>
                    <td>
                      <div className="flex items-center gap-2">
                        <Avatar name={d.counterpart.name} url={d.counterpart.avatarUrl} initials={d.counterpart.initials} size={24} />
                        {d.counterpart.name}
                      </div>
                    </td>
                    <td>{d.deliverableSummary}</td>
                    <td className="num">{money(d.price)}</td>
                    <td className="whitespace-nowrap text-muted">{fmtDateTime(d.deadlineAt)}</td>
                    <td className="whitespace-nowrap text-muted">{fmtDateTime(d.updatedAt)}</td>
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
