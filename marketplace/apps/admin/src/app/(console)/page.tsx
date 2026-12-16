import Link from 'next/link';
import type { Metadata } from 'next';
import { ArrowRight, Building2, ClipboardCheck, CreditCard, FileBadge, Scale, UserRound } from 'lucide-react';
import { DEAL_STATUS_LABELS, type AdminOverviewDTO } from '@cm/shared';
import { Card, DealStatusChip, ErrorState, PageHeader, cx } from '@/components/ui';
import { money, num } from '@/lib/format';
import { apiGet } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Overview' };

export default async function OverviewPage() {
  const res = await apiGet<AdminOverviewDTO>('/v1/admin/overview');
  if (!res.ok) {
    return (
      <>
        <PageHeader title="Overview" />
        <ErrorState error={res.error} status={res.status} />
        {res.status === 403 && (
          <p className="mt-4 text-[13px] text-muted">
            Support agents start from the <Link className="link" href="/support">support queue</Link>.
          </p>
        )}
      </>
    );
  }
  const o = res.data;
  const queues = [
    { label: 'Creator profiles to review', value: o.pendingCreatorReviews, href: '/creators', icon: UserRound },
    { label: 'Business profiles to review', value: o.pendingBusinessReviews, href: '/businesses', icon: Building2 },
    { label: 'Permits to review', value: o.pendingPermitReviews, href: '/permits', icon: FileBadge },
    { label: 'Content awaiting review', value: o.contentAwaitingReview, href: '/content', icon: ClipboardCheck },
    { label: 'Open disputes', value: o.openDisputes, href: '/disputes?status=open', icon: Scale },
    { label: 'Payments needing attention', value: o.paymentsNeedingAttention, href: '/payments?attention=1', icon: CreditCard },
  ];
  const totalNeeding = queues.reduce((s, q) => s + q.value, 0);
  const kpis = [
    { label: 'New users (7 days)', value: num(o.newUsers7d) },
    { label: 'Active deals', value: num(o.activeDeals) },
    { label: 'Completed deals', value: num(o.completedDeals) },
    { label: 'Gross deal value', value: money(o.grossDealValue), hint: 'Deal price of confirmed payments' },
    { label: 'Platform revenue', value: money(o.platformRevenue), hint: 'Commission recorded in the ledger' },
  ];
  const totalDeals = o.dealsByStatus.reduce((s, d) => s + d.count, 0);

  return (
    <>
      <PageHeader
        title="Overview"
        description={totalNeeding ? `${totalNeeding} item${totalNeeding === 1 ? '' : 's'} waiting across the review queues.` : 'All review queues are clear.'}
      />

      {o.paymentMode !== 'live' && (
        <div className="mb-6 rounded-[14px] border border-[#efdcb8] bg-warning-bg px-4 py-3 text-[13px] text-warning">
          <p className="font-semibold">{o.paymentMode === 'sandbox' ? 'Sandbox payments — no real money moves' : 'Payments are unavailable'}</p>
          <p className="mt-0.5">
            {o.paymentMode === 'sandbox'
              ? 'Checkout, refunds and payouts run against the test provider. Amounts below are test transactions, not revenue.'
              : 'No payment provider is configured. Checkout, refunds and payouts cannot run.'}
          </p>
        </div>
      )}

      <h2 className="mb-2 text-[13px] font-semibold uppercase tracking-wider text-muted">Needs attention</h2>
      <div className="mb-8 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {queues.map((q) => {
          const Icon = q.icon;
          const hot = q.value > 0;
          return (
            <Link
              key={q.href}
              href={q.href}
              className={cx('card group flex items-center gap-3 px-4 py-3.5 transition-colors hover:border-line-strong', hot && 'border-s-4 border-s-coral-500')}
            >
              <span className={cx('grid size-9 shrink-0 place-items-center rounded-[10px]', hot ? 'bg-[#fff0ec] text-[#b4412d]' : 'bg-navy-50 text-navy-900')}>
                <Icon aria-hidden className="size-[18px]" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[13px] text-muted">{q.label}</span>
                <span className="block text-[22px] font-semibold tabular-nums leading-tight text-navy-900">{q.value}</span>
              </span>
              <ArrowRight aria-hidden className="size-4 text-muted transition-transform group-hover:translate-x-0.5 rtl:rotate-180" />
            </Link>
          );
        })}
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Card title="Marketplace" id="kpis">
          <dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3">
            {kpis.map((k) => (
              <div key={k.label}>
                <dt className="text-[12px] text-muted">{k.label}</dt>
                <dd className="mt-0.5 text-[18px] font-semibold tabular-nums text-navy-900">{k.value}</dd>
                {k.hint && <dd className="text-[11.5px] text-muted">{k.hint}</dd>}
              </div>
            ))}
          </dl>
        </Card>
        <Card title="Deals by status" id="by-status" bodyClassName="p-0" actions={<Link href="/deals" className="link text-[12px]">All deals</Link>}>
          {o.dealsByStatus.length === 0 ? (
            <p className="px-4 py-6 text-[13px] text-muted">No deals yet.</p>
          ) : (
            <table className="dt">
              <caption className="sr-only">Number of deals in each status</caption>
              <thead>
                <tr>
                  <th scope="col">Status</th>
                  <th scope="col" className="num">Deals</th>
                  <th scope="col" className="num">Share</th>
                </tr>
              </thead>
              <tbody>
                {o.dealsByStatus.map((d) => (
                  <tr key={d.status}>
                    <td>
                      <Link href={`/deals?status=${d.status}`} aria-label={`${DEAL_STATUS_LABELS[d.status] ?? d.status} deals`}>
                        <DealStatusChip status={d.status} />
                      </Link>
                    </td>
                    <td className="num">{d.count}</td>
                    <td className="num text-muted">{totalDeals ? Math.round((d.count / totalDeals) * 100) : 0}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      </div>
    </>
  );
}
