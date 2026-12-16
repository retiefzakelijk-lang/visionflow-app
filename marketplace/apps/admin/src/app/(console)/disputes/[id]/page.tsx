import Link from 'next/link';
import type { Metadata } from 'next';
import { ArrowRight } from 'lucide-react';
import { OpenPrivateFile, SimpleAction } from '@/components/actions';
import { QuoteBreakdown, SubmissionsCard, TimelineCard } from '@/components/deal-sections';
import { DisputeResolveForm, OUTCOME_LABELS } from '@/components/money-forms';
import { Card, Chip, DealStatusChip, ErrorState, KV, PageHeader, SampleBadge, StatusChip } from '@/components/ui';
import type { DisputeDetailResponse, DisputeRow } from '@/lib/admin-types';
import { fmtDateTime, humanize, money, shortId } from '@/lib/format';
import { apiGet, getStaff } from '@/lib/server-api';
import type { DisputeOutcome } from '@cm/shared';

export const metadata: Metadata = { title: 'Dispute' };

export default async function DisputeDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [res, list, me] = await Promise.all([
    apiGet<DisputeDetailResponse>(`/v1/admin/disputes/${encodeURIComponent(id)}`),
    apiGet<{ items: DisputeRow[] }>('/v1/admin/disputes'),
    getStaff(),
  ]);
  if (!res.ok) {
    return (
      <>
        <PageHeader title="Dispute" back={{ href: '/disputes', label: 'Disputes' }} />
        <ErrorState error={res.error} status={res.status} />
      </>
    );
  }
  const { dispute, evidence, deal } = res.data;
  // The detail endpoint returns only the owner's id; the list carries the owner's name.
  const ownerName = list.ok ? list.data.items.find((d) => d.id === dispute.id)?.adminOwner : null;
  const mine = me.ok && dispute.admin_owner_id === me.data.id;
  const resolved = dispute.status === 'resolved';

  return (
    <>
      <PageHeader
        back={{ href: '/disputes', label: 'Disputes' }}
        title={
          <span className="inline-flex flex-wrap items-center gap-2.5">
            Dispute on {deal.reference} <StatusChip status={dispute.status} /> <SampleBadge show={deal.isDemo} />
          </span>
        }
        description={`${deal.business.name} with ${deal.creator.name} · opened by the ${dispute.opened_by_role} on ${fmtDateTime(dispute.createdAt)}`}
        actions={
          !resolved && (
            <>
              {mine ? (
                <Chip tone="info">Assigned to you</Chip>
              ) : (
                <SimpleAction label="Assign to me" icon="assign" path={`/v1/admin/disputes/${dispute.id}/assign`} permission="disputes.manage" successMessage="Assigned to you" />
              )}
              <DisputeResolveForm
                disputeId={dispute.id}
                dealReference={deal.reference}
                statusBefore={dispute.status_before}
                payment={deal.payment ? { amount: deal.payment.amount, refundedAmount: deal.payment.refundedAmount, status: deal.payment.status } : null}
              />
            </>
          )
        }
      />

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 space-y-5">
          <Card title="Case" id="case">
            <KV
              items={[
                ['Reason', humanize(dispute.reason)],
                ['Opened by', humanize(dispute.opened_by_role)],
                ['Deal status before dispute', dispute.status_before ? <DealStatusChip key="b" status={dispute.status_before} /> : '—'],
                ['Admin owner', mine ? 'You' : (ownerName ?? (dispute.admin_owner_id ? shortId(dispute.admin_owner_id) : 'Unassigned'))],
                ['Opened', fmtDateTime(dispute.createdAt)],
              ]}
            />
            <div className="mt-4 rounded-[12px] border border-line bg-cream-50 px-3.5 py-3">
              <p className="mb-1 text-[12px] font-semibold text-muted">Description from the {dispute.opened_by_role}</p>
              <p className="whitespace-pre-wrap text-[13.5px]">{dispute.description}</p>
            </div>
          </Card>

          {resolved && (
            <Card title="Resolution" id="resolution">
              <KV
                items={[
                  ['Outcome', dispute.outcome ? (OUTCOME_LABELS[dispute.outcome as DisputeOutcome] ?? humanize(dispute.outcome)) : '—'],
                  ['Resolved', fmtDateTime(dispute.resolvedAt)],
                  ['Refund reference', dispute.refund_id ? <span key="r" className="font-mono text-[12px]">{shortId(dispute.refund_id)}</span> : '—'],
                ]}
              />
              {dispute.resolution && <p className="mt-3 whitespace-pre-wrap text-[13.5px]">{dispute.resolution}</p>}
            </Card>
          )}

          <Card title={`Evidence (${evidence.length})`} id="evidence">
            {evidence.length === 0 ? (
              <p className="text-[13px] text-muted">Neither party has uploaded evidence.</p>
            ) : (
              <ul className="divide-y divide-line">
                {evidence.map((e) => (
                  <li key={e.uploadId} className="flex items-center justify-between gap-3 py-2 text-[13px]">
                    <span>
                      {e.fileName} <span className="text-muted">· {e.mimeType} · {fmtDateTime(e.createdAt)}</span>
                    </span>
                    <OpenPrivateFile path={`/v1/admin/evidence/${e.uploadId}/url`} label="Open" permission="content.review" />
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <TimelineCard deal={deal} />
          <SubmissionsCard deal={deal} />
        </div>

        <aside className="space-y-5">
          <Card title="Related deal" id="deal">
            <KV
              items={[
                ['Reference', <Link key="r" href={`/deals/${deal.id}`} className="link">{deal.reference}</Link>],
                ['Status', <DealStatusChip key="s" status={deal.status} />],
                ['Deliverable', deal.deliverableSummary],
                ['Price', money(deal.price)],
              ]}
            />
            <Link href={`/deals/${deal.id}`} className="btn btn-secondary mt-4 w-full">
              Full deal, messages and activity <ArrowRight aria-hidden className="size-4 rtl:rotate-180" />
            </Link>
          </Card>
          <Card title="Payment state" id="payment">
            {deal.payment ? (
              <>
                <KV
                  items={[
                    ['Payment', <StatusChip key="p" status={deal.payment.status} />],
                    ['Charged', money(deal.payment.amount)],
                    ['Refunded', money(deal.payment.refundedAmount)],
                    ['Payout', deal.payout ? <StatusChip key="po" status={deal.payout.status} /> : 'None (frozen while disputed)'],
                  ]}
                />
                <Link href={`/payments/${deal.payment.id}`} className="link mt-3 inline-block text-[13px]">
                  Payment detail
                </Link>
              </>
            ) : (
              <p className="text-[13px] text-muted">No payment was taken for this deal.</p>
            )}
            {deal.quote && (
              <details className="mt-3">
                <summary className="cursor-pointer text-[12.5px] font-semibold text-navy-900">Fee breakdown</summary>
                <div className="mt-2">
                  <QuoteBreakdown quote={deal.quote} />
                </div>
              </details>
            )}
          </Card>
        </aside>
      </div>
    </>
  );
}
