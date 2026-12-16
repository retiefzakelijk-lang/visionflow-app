import Link from 'next/link';
import type { Metadata } from 'next';
import { ArrowRight } from 'lucide-react';
import { DEAL_STATUSES, DEAL_STATUS_LABELS, TERMINAL_STATUSES, type DealStatus } from '@cm/shared';
import { ConfirmAction } from '@/components/actions';
import {
  ActivityCard, LedgerCard, MessagesCard, MetricsCard, NotesCard, PartiesCard, PostLinksCard, QuoteBreakdown, SubmissionsCard, TermsCard, TimelineCard,
} from '@/components/deal-sections';
import { SandboxPayoutControls } from '@/components/sandbox-payout';
import { Card, DealStatusChip, ErrorState, KV, Mono, PageHeader, SampleBadge, StatusChip } from '@/components/ui';
import type { AdminDealResponse } from '@/lib/admin-types';
import { fmtDateTime, humanize, money } from '@/lib/format';
import { apiGet } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Deal' };

const PAYOUT_READY: DealStatus[] = ['content_approved', 'live_post_confirmed', 'payout_pending'];

export default async function DealDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const res = await apiGet<AdminDealResponse>(`/v1/admin/deals/${encodeURIComponent(id)}`);
  if (!res.ok) {
    return (
      <>
        <PageHeader title="Deal" back={{ href: '/deals', label: 'Deals' }} />
        <ErrorState error={res.error} status={res.status} />
      </>
    );
  }
  const { deal, activity, ledger, notes, messages } = res.data;
  const actions = new Set(deal.availableActions);
  const quote = deal.quote;
  const lastHold = activity.find((a) => a.toStatus === 'on_hold');
  const releaseTargets = DEAL_STATUSES.filter((s) => !TERMINAL_STATUSES.includes(s) && s !== 'on_hold' && s !== 'disputed');
  const payoutActive = deal.payout && ['pending', 'processing', 'paid'].includes(deal.payout.status);
  const canInitiatePayout = PAYOUT_READY.includes(deal.status) && !payoutActive && !deal.dispute?.status?.match(/open|under_review/);

  return (
    <>
      <PageHeader
        back={{ href: '/deals', label: 'Deals' }}
        title={
          <span className="inline-flex flex-wrap items-center gap-2.5">
            {deal.reference} <DealStatusChip status={deal.status} /> <SampleBadge show={deal.isDemo} />
          </span>
        }
        description={
          <>
            {deal.business.name} with {deal.creator.name} · {deal.deliverableSummary} · {money(deal.price)}
            <span className="mt-1 block">{deal.statusExplanation}</span>
          </>
        }
      />

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 space-y-5">
          <TimelineCard deal={deal} />
          <TermsCard deal={deal} />
          <SubmissionsCard deal={deal} />
          <PostLinksCard deal={deal} />
          <MetricsCard deal={deal} />
          <ActivityCard activity={activity} />
          <MessagesCard messages={messages} />
          <LedgerCard ledger={ledger} />
        </div>

        <aside className="space-y-5">
          <Card title="Admin actions" id="actions">
            <div className="flex flex-col items-stretch gap-3">
              {actions.has('hold') && (
                <ConfirmAction
                  label="Put deal on hold"
                  icon="pause"
                  variant="danger"
                  title={`Put ${deal.reference} on hold`}
                  consequence="The deal pauses immediately. Both parties are told our team is reviewing it, and payouts are frozen until the hold is released."
                  confirmLabel="Put on hold"
                  path={`/v1/admin/deals/${deal.id}/hold`}
                  permission="disputes.manage"
                  successMessage="Deal is on hold"
                  destructive
                />
              )}
              {actions.has('release_hold') && (
                <ConfirmAction
                  label="Release hold"
                  icon="play"
                  variant="primary"
                  title={`Release the hold on ${deal.reference}`}
                  consequence="The deal leaves on-hold and continues from the status you choose. Both parties see the change in their deal history."
                  confirmLabel="Release hold"
                  path={`/v1/admin/deals/${deal.id}/release-hold`}
                  select={{
                    name: 'targetStatus',
                    label: 'Continue from',
                    options: releaseTargets.map((s) => ({ value: s, label: DEAL_STATUS_LABELS[s] + (s === lastHold?.fromStatus ? ' (status before hold)' : '') })),
                    defaultValue: lastHold?.fromStatus ?? '',
                    hint: 'Normally the status the deal was in before the hold.',
                  }}
                  permission="disputes.manage"
                  successMessage="Hold released"
                />
              )}
              {actions.has('cancel') && (
                <ConfirmAction
                  label="Cancel deal"
                  icon="ban"
                  variant="danger"
                  title={`Cancel ${deal.reference}`}
                  consequence="The deal is cancelled for both parties and cannot be reopened. This is only possible before payment; if a payment exists it must be refunded first."
                  amount={deal.price}
                  amountLabel="Deal value"
                  confirmLabel="Cancel deal"
                  path={`/v1/admin/deals/${deal.id}/cancel`}
                  sendConfirm
                  permission="disputes.manage"
                  successMessage="Deal cancelled"
                  destructive
                />
              )}
              {canInitiatePayout && (
                <ConfirmAction
                  label="Initiate payout"
                  icon="banknote"
                  variant="primary"
                  title={`Initiate payout for ${deal.reference}`}
                  consequence={`Release conditions are checked again by the API, then a payout to ${deal.creator.name} is created with the payment provider. The creator's payout setup must be complete.`}
                  amount={quote?.creatorPayout ?? null}
                  amountLabel="Creator payout"
                  confirmLabel="Create payout"
                  path={`/v1/admin/deals/${deal.id}/payout`}
                  sendConfirm
                  permission="finance.payout"
                  successMessage="Payout created"
                />
              )}
              {deal.dispute && deal.dispute.status !== 'resolved' && (
                <Link href={`/disputes/${deal.dispute.id}`} className="btn btn-primary">
                  Open dispute case <ArrowRight aria-hidden className="size-4 rtl:rotate-180" />
                </Link>
              )}
              {deal.payment && (
                <Link href={`/payments/${deal.payment.id}`} className="btn btn-secondary">
                  Payment and refunds <ArrowRight aria-hidden className="size-4 rtl:rotate-180" />
                </Link>
              )}
              {!actions.has('hold') && !actions.has('release_hold') && !actions.has('cancel') && !canInitiatePayout && !deal.dispute && !deal.payment && (
                <p className="text-[13px] text-muted">No admin actions are available in this status.</p>
              )}
            </div>
          </Card>

          <PartiesCard deal={deal} />

          <Card title="Payment" id="payment">
            {deal.payment ? (
              <KV
                items={[
                  ['Status', <StatusChip key="s" status={deal.payment.status} />],
                  ['Charged', money(deal.payment.amount)],
                  ['Refunded', money(deal.payment.refundedAmount)],
                  ['Provider', `${deal.payment.provider}${deal.payment.providerStatus ? ` · ${humanize(deal.payment.providerStatus)}` : ''}`],
                  ['Updated', fmtDateTime(deal.payment.updatedAt)],
                ]}
              />
            ) : (
              <p className="text-[13px] text-muted">No payment yet.</p>
            )}
            {quote && (
              <details className="mt-3">
                <summary className="cursor-pointer text-[12.5px] font-semibold text-navy-900">Fee breakdown</summary>
                <div className="mt-2">
                  <QuoteBreakdown quote={quote} />
                </div>
              </details>
            )}
          </Card>

          <Card title="Payout" id="payout">
            {deal.payout ? (
              <>
                <KV
                  items={[
                    ['Status', <StatusChip key="s" status={deal.payout.status} />],
                    ['Amount', money(deal.payout.amount)],
                    ['Provider ref.', <Mono key="r">{deal.payout.providerReferenceMasked ?? '—'}</Mono>],
                    ['Failure', deal.payout.failureReason ? humanize(deal.payout.failureReason) : '—'],
                    ['Updated', fmtDateTime(deal.payout.updatedAt)],
                  ]}
                />
                <SandboxPayoutControls payoutId={deal.payout.id} amount={deal.payout.amount} status={deal.payout.status} />
              </>
            ) : (
              <p className="text-[13px] text-muted">No payout has been created.</p>
            )}
          </Card>

          {deal.dispute && (
            <Card title="Dispute" id="dispute">
              <KV
                items={[
                  ['Status', <StatusChip key="s" status={deal.dispute.status} />],
                  ['Reason', humanize(deal.dispute.reason)],
                  ['Opened by', humanize(deal.dispute.openedByRole)],
                  ['Opened', fmtDateTime(deal.dispute.createdAt)],
                  ['Outcome', deal.dispute.outcome ? humanize(deal.dispute.outcome) : '—'],
                ]}
              />
              <Link href={`/disputes/${deal.dispute.id}`} className="link mt-3 inline-block text-[13px]">
                View dispute
              </Link>
            </Card>
          )}

          <NotesCard notes={notes} subjectType="deal" subjectId={deal.id} />
        </aside>
      </div>
    </>
  );
}
