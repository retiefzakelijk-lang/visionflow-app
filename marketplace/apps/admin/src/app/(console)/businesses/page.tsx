import Link from 'next/link';
import type { Metadata } from 'next';
import { PLATFORM_LABELS } from '@cm/shared';
import { ProfileReviewActions } from '@/components/review-actions';
import { Avatar, Card, EmptyState, ErrorState, KV, PageHeader, SampleBadge, StatusChip, Tabs, cx } from '@/components/ui';
import type { BusinessQueueItem } from '@/lib/admin-types';
import { fmtDateTime, humanize, money } from '@/lib/format';
import { apiGet } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Businesses' };
const STATUSES = [
  { value: 'pending_review', label: 'Waiting for review' },
  { value: 'active', label: 'Active' },
  { value: 'restricted', label: 'Restricted' },
  { value: 'incomplete', label: 'Incomplete' },
] as const;

export default async function BusinessesPage({ searchParams }: { searchParams: Promise<{ status?: string; id?: string }> }) {
  const sp = await searchParams;
  const status = STATUSES.find((s) => s.value === sp.status)?.value ?? 'pending_review';
  const res = await apiGet<{ items: BusinessQueueItem[] }>(`/v1/admin/queues/businesses?status=${status}`);
  const items = res.ok ? res.data.items : [];
  const selected = items.find((b) => b.id === sp.id) ?? items[0];

  return (
    <>
      <PageHeader title="Businesses" description="Verify business details and trade licence information before a business can transact." />
      <Tabs label="Business status" current={status} items={STATUSES.map((s) => ({ value: s.value, label: s.label, href: `/businesses?status=${s.value}` }))} />
      {!res.ok ? (
        <ErrorState error={res.error} status={res.status} />
      ) : items.length === 0 ? (
        <Card>
          <EmptyState title="Queue is clear">No business profiles are in “{STATUSES.find((s) => s.value === status)?.label}”.</EmptyState>
        </Card>
      ) : (
        <div className="grid gap-5 xl:grid-cols-[360px_minmax(0,1fr)]">
          <nav aria-label="Business profiles" className="card max-h-[calc(100dvh-220px)] overflow-y-auto p-1.5">
            <ul className="space-y-0.5">
              {items.map((b) => (
                <li key={b.id}>
                  <Link
                    href={`/businesses?status=${status}&id=${b.id}`}
                    aria-current={b.id === selected?.id ? 'true' : undefined}
                    className={cx('flex items-center gap-3 rounded-[12px] px-2.5 py-2', b.id === selected?.id ? 'bg-navy-50' : 'hover:bg-cream-50')}
                  >
                    <Avatar name={b.businessName} url={b.logoUrl} size={36} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold text-navy-900">{b.businessName}</span>
                      <span className="block truncate text-[12px] text-muted">
                        {humanize(b.businessType)} · {b.city}
                      </span>
                    </span>
                    <SampleBadge show={b.isDemo} />
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          {selected && (
            <div className="min-w-0 space-y-5">
              <Card>
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <Avatar name={selected.businessName} url={selected.logoUrl} size={56} />
                    <div>
                      <h2 className="flex flex-wrap items-center gap-2 text-[18px] font-semibold text-navy-900">
                        {selected.businessName} <StatusChip status={selected.status} /> <SampleBadge show={selected.isDemo} />
                      </h2>
                      <p className="text-[13px] text-muted">
                        {humanize(selected.businessType)} · {selected.category?.name ?? 'No category'} · registered {fmtDateTime(selected.createdAt)}
                      </p>
                    </div>
                  </div>
                  <ProfileReviewActions kind="businesses" id={selected.id} name={selected.businessName} pending={selected.status === 'pending_review'} />
                </div>
                {selected.description && <p className="mt-4 max-w-3xl whitespace-pre-wrap text-[13.5px]">{selected.description}</p>}
              </Card>
              <div className="grid gap-5 lg:grid-cols-2">
                <Card title="Business details" id="details">
                  <KV
                    items={[
                      ['Trade licence no.', selected.tradeLicenceNumber ?? <span key="t" className="text-muted">Not provided</span>],
                      ['Owner email', selected.ownerEmail],
                      ['Business email', selected.businessEmail ?? '—'],
                      ['Business phone', selected.businessPhone ?? '—'],
                      ['Location', [selected.area, selected.city, selected.emirate].filter(Boolean).join(', ')],
                      ['Website', selected.websiteUrl ? <a key="w" className="link" href={selected.websiteUrl} target="_blank" rel="noopener noreferrer nofollow">{selected.websiteUrl}</a> : '—'],
                      ['Instagram', selected.instagramHandle ? `@${selected.instagramHandle}` : '—'],
                      ['TikTok', selected.tiktokHandle ? `@${selected.tiktokHandle}` : '—'],
                      ['Verified', selected.verified ? 'Yes' : 'No'],
                    ]}
                  />
                </Card>
                <Card title="Campaign preferences" id="prefs">
                  {selected.preferences ? (
                    <KV
                      items={[
                        ['Goal', humanize(selected.preferences.marketingGoal)],
                        ['Categories', selected.preferences.preferredCategories.join(', ') || '—'],
                        ['Budget', selected.preferences.budgetMin || selected.preferences.budgetMax ? `${money(selected.preferences.budgetMin)} – ${money(selected.preferences.budgetMax)}` : '—'],
                        ['Platforms', selected.preferences.preferredPlatforms.map((p) => PLATFORM_LABELS[p]).join(', ') || '—'],
                        ['Emirates', selected.preferences.preferredEmirates.join(', ') || '—'],
                      ]}
                    />
                  ) : (
                    <p className="text-[13px] text-muted">No preferences set.</p>
                  )}
                </Card>
              </div>
            </div>
          )}
        </div>
      )}
    </>
  );
}
