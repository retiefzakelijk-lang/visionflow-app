import Link from 'next/link';
import type { Metadata } from 'next';
import { ExternalLink } from 'lucide-react';
import { PLATFORM_LABELS, type CreatorStatus } from '@cm/shared';
import { ProfileReviewActions } from '@/components/review-actions';
import { Avatar, Card, Chip, EmptyState, ErrorState, KV, MetricSourceBadge, PageHeader, SampleBadge, StatusChip, Tabs, cx } from '@/components/ui';
import type { CreatorQueueItem } from '@/lib/admin-types';
import { bps, fmtDateTime, humanize, money, num } from '@/lib/format';
import { mediaSrc } from '@/lib/media';
import { apiGet } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Creators' };
const STATUSES: { value: Extract<CreatorStatus, 'pending_review' | 'needs_changes' | 'active' | 'draft'>; label: string }[] = [
  { value: 'pending_review', label: 'Waiting for review' },
  { value: 'needs_changes', label: 'Changes requested' },
  { value: 'active', label: 'Active' },
  { value: 'draft', label: 'Draft' },
];

export default async function CreatorsPage({ searchParams }: { searchParams: Promise<{ status?: string; id?: string }> }) {
  const sp = await searchParams;
  const status = STATUSES.find((s) => s.value === sp.status)?.value ?? 'pending_review';
  const res = await apiGet<{ items: CreatorQueueItem[] }>(`/v1/admin/queues/creators?status=${status}`);
  const items = res.ok ? res.data.items : [];
  const selected = items.find((c) => c.id === sp.id) ?? items[0];

  return (
    <>
      <PageHeader title="Creators" description="Check identity, social accounts and packages before a creator becomes visible to businesses. Creator-provided metrics are not verified." />
      <Tabs label="Creator status" current={status} items={STATUSES.map((s) => ({ value: s.value, label: s.label, href: `/creators?status=${s.value}` }))} />
      {!res.ok ? (
        <ErrorState error={res.error} status={res.status} />
      ) : items.length === 0 ? (
        <Card>
          <EmptyState title="Queue is clear">No creator profiles are in “{STATUSES.find((s) => s.value === status)?.label}”.</EmptyState>
        </Card>
      ) : (
        <div className="grid gap-5 xl:grid-cols-[360px_minmax(0,1fr)]">
          <nav aria-label="Creator profiles" className="card max-h-[calc(100dvh-220px)] overflow-y-auto p-1.5">
            <ul className="space-y-0.5">
              {items.map((c) => (
                <li key={c.id}>
                  <Link
                    href={`/creators?status=${status}&id=${c.id}`}
                    aria-current={c.id === selected?.id ? 'true' : undefined}
                    className={cx('flex items-center gap-3 rounded-[12px] px-2.5 py-2', c.id === selected?.id ? 'bg-navy-50' : 'hover:bg-cream-50')}
                  >
                    <Avatar name={c.displayName} url={c.avatarUrl} initials={c.initials} size={36} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5 truncate font-semibold text-navy-900">{c.displayName}</span>
                      <span className="block truncate text-[12px] text-muted">
                        {c.primaryCategory?.name ?? 'No category'} · {c.city}
                      </span>
                    </span>
                    <span className="flex flex-col items-end gap-1">
                      <SampleBadge show={c.isDemo} />
                      <span className="text-[11px] text-muted">{c.submittedAt ? fmtDateTime(c.submittedAt).slice(0, 11) : ''}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          {selected && <CreatorDetail c={selected} />}
        </div>
      )}
    </>
  );
}

function CreatorDetail({ c }: { c: CreatorQueueItem }) {
  return (
    <div className="min-w-0 space-y-5">
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <Avatar name={c.displayName} url={c.avatarUrl} initials={c.initials} size={56} />
            <div>
              <h2 className="flex flex-wrap items-center gap-2 text-[18px] font-semibold text-navy-900">
                {c.displayName} <StatusChip status={c.status} /> <SampleBadge show={c.isDemo} />
              </h2>
              <p className="text-[13px] text-muted">
                {c.legalName ? `Legal name: ${c.legalName} · ` : ''}
                {c.city}, {c.emirate} · {c.languages.join(', ') || 'No languages listed'}
              </p>
            </div>
          </div>
          <ProfileReviewActions kind="creators" id={c.id} name={c.displayName} pending={c.status === 'pending_review'} />
        </div>
        {c.bio && <p className="mt-4 max-w-3xl whitespace-pre-wrap text-[13.5px]">{c.bio}</p>}
        {c.reviewNote && (
          <p className="mt-3 rounded-[10px] border border-[#efdcb8] bg-warning-bg px-3 py-2 text-[12.5px] text-warning">Last review note: {c.reviewNote}</p>
        )}
      </Card>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Profile" id="profile">
          <KV
            items={[
              ['Categories', c.categories.map((x) => x.name).join(', ') || '—'],
              ['Platforms', c.platforms.map((p) => PLATFORM_LABELS[p]).join(', ') || '—'],
              ['Starting price', money(c.startingPrice)],
              ['Available for work', c.availableForWork ? 'Yes' : 'No'],
              ['Payout setup', <StatusChip key="p" status={c.payoutStatus} />],
              ['Rating', c.rating.count ? `${c.rating.average?.toFixed(1)} from ${c.rating.count} reviews` : 'No reviews'],
            ]}
          />
        </Card>
        <Card title="Permit" id="permit">
          {c.permitSubmission ? (
            <KV
              items={[
                ['Status', <StatusChip key="s" status={c.permitSubmission.status} />],
                ['Permit number', c.permitSubmission.permitNumber ?? '—'],
                ['Issuing authority', c.permitSubmission.issuingAuthority ?? '—'],
                ['Expires', c.permitSubmission.expiresOn ?? '—'],
                ['Review note', c.permitSubmission.reviewNote ?? '—'],
              ]}
            />
          ) : (
            <p className="text-[13px] text-muted">No permit submitted.</p>
          )}
          <Link href="/permits" className="link mt-3 inline-block text-[12.5px]">
            Open permit review
          </Link>
        </Card>
      </div>

      <Card title="Social accounts" id="social" bodyClassName="p-0">
        {c.socialAccounts.length === 0 ? (
          <p className="px-4 py-4 text-[13px] text-muted">No social accounts connected.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="dt">
              <thead>
                <tr>
                  <th>Account</th>
                  <th className="num">Followers</th>
                  <th className="num">Avg views</th>
                  <th className="num">Engagement</th>
                  <th className="num">UAE audience</th>
                  <th>Source</th>
                  <th>Evidence</th>
                  <th>Updated</th>
                </tr>
              </thead>
              <tbody>
                {c.socialAccounts.map((s) => (
                  <tr key={s.id}>
                    <td>
                      <a href={s.profileUrl} target="_blank" rel="noopener noreferrer nofollow" className="link inline-flex items-center gap-1">
                        {PLATFORM_LABELS[s.platform]} @{s.handle} <ExternalLink aria-hidden className="size-3" />
                      </a>
                    </td>
                    <td className="num">{num(s.followers)}</td>
                    <td className="num">{num(s.avgViews)}</td>
                    <td className="num">{bps(s.engagementBps)}</td>
                    <td className="num">{bps(s.uaeAudienceBps)}</td>
                    <td><MetricSourceBadge source={s.source} /></td>
                    <td>{s.hasEvidence ? 'Screenshot attached' : 'None'}</td>
                    <td className="whitespace-nowrap text-muted">{fmtDateTime(s.updatedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card title={`Packages (${c.packages.filter((p) => !p.archived).length})`} id="packages" bodyClassName="p-0">
        {c.packages.length === 0 ? (
          <p className="px-4 py-4 text-[13px] text-muted">No packages yet.</p>
        ) : (
          <table className="dt">
            <thead>
              <tr>
                <th>Package</th>
                <th>Platform</th>
                <th>Delivery</th>
                <th className="num">Price</th>
                <th className="num">Days</th>
                <th className="num">Revisions</th>
                <th>Usage rights</th>
              </tr>
            </thead>
            <tbody>
              {c.packages.map((p) => (
                <tr key={p.id} className={p.archived ? 'opacity-60' : ''}>
                  <td className="font-medium">
                    {p.title} {p.archived && <Chip>Archived</Chip>}
                  </td>
                  <td>{PLATFORM_LABELS[p.platform]}</td>
                  <td>{p.deliveryMode === 'posted' ? 'Posted' : 'UGC only'}</td>
                  <td className="num">{money(p.price)}</td>
                  <td className="num">{p.deliveryDays}</td>
                  <td className="num">{p.revisionsIncluded}</td>
                  <td className="max-w-[220px] truncate" title={p.usageRights}>{p.usageRights}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      {c.portfolio.length > 0 && (
        <Card title={`Portfolio (${c.portfolio.length})`} id="portfolio">
          <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-6">
            {c.portfolio.map((p) => {
              const src = p.format === 'image' ? mediaSrc(p.url) : null;
              return (
                <li key={p.id} className="aspect-square overflow-hidden rounded-[12px] border border-line bg-cream-50">
                  {src ? (
                    <img src={src} alt={p.caption ?? `Portfolio item ${p.position + 1}`} className="size-full object-cover" loading="lazy" />
                  ) : (
                    <span className="grid size-full place-items-center text-[12px] text-muted">{humanize(p.format)}</span>
                  )}
                </li>
              );
            })}
          </ul>
        </Card>
      )}
    </div>
  );
}
