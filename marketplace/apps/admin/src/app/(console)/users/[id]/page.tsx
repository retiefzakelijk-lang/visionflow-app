import Link from 'next/link';
import type { Metadata } from 'next';
import { PLATFORM_LABELS } from '@cm/shared';
import { NotesCard } from '@/components/deal-sections';
import { UserStatusActions } from '@/components/review-actions';
import { Card, DealStatusChip, ErrorState, KV, MetricSourceBadge, Mono, PageHeader, SampleBadge, StatusChip } from '@/components/ui';
import type { UserDetailResponse } from '@/lib/admin-types';
import { fmtDateTime, humanize, money, num } from '@/lib/format';
import { apiGet, getStaff } from '@/lib/server-api';

export const metadata: Metadata = { title: 'User' };

export default async function UserDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [res, me] = await Promise.all([apiGet<UserDetailResponse>(`/v1/admin/users/${encodeURIComponent(id)}`), getStaff()]);
  if (!res.ok) {
    return (
      <>
        <PageHeader title="User" back={{ href: '/users', label: 'Users' }} />
        <ErrorState error={res.error} status={res.status} />
      </>
    );
  }
  const { user, business, creator, notes, deals } = res.data;
  const isStaff = user.role === 'admin' || user.role === 'support';
  const isSelf = me.ok && me.data.id === user.id;

  return (
    <>
      <PageHeader
        back={{ href: '/users', label: 'Users' }}
        title={
          <span className="inline-flex flex-wrap items-center gap-2.5">
            {user.fullName} <StatusChip status={user.status} /> <SampleBadge show={user.isDemo} />
          </span>
        }
        description={`${humanize(user.role)} · ${user.email}`}
        actions={
          isStaff ? (
            <span className="text-[12px] text-muted">Staff accounts are managed outside this screen.</span>
          ) : isSelf ? null : (
            <UserStatusActions userId={user.id} name={user.fullName} status={user.status} />
          )
        }
      />
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 space-y-5">
          {business && (
            <Card title="Business profile" id="business" actions={<Link className="link text-[12px]" href={`/businesses?status=${business.status}&id=${business.id}`}>Open in review queue</Link>}>
              <KV
                items={[
                  ['Business', <span key="b" className="inline-flex items-center gap-2">{business.businessName} <SampleBadge show={business.isDemo} /></span>],
                  ['Status', <StatusChip key="s" status={business.status} />],
                  ['Type', humanize(business.businessType)],
                  ['Category', business.category?.name ?? '—'],
                  ['Trade licence no.', business.tradeLicenceNumber ?? '—'],
                  ['Location', [business.area, business.city, business.emirate].filter(Boolean).join(', ')],
                  ['Review note', business.reviewNote ?? '—'],
                ]}
              />
            </Card>
          )}
          {creator && (
            <Card title="Creator profile" id="creator" actions={<Link className="link text-[12px]" href={`/creators?status=${creator.status}&id=${creator.id}`}>Open in review queue</Link>}>
              <KV
                items={[
                  ['Display name', creator.displayName],
                  ['Status', <StatusChip key="s" status={creator.status} />],
                  ['Permit', <StatusChip key="p" status={creator.permitSubmission?.status ?? 'not_submitted'} />],
                  ['Payout setup', <StatusChip key="po" status={creator.payoutStatus} />],
                  ['Location', `${creator.city}, ${creator.emirate}`],
                  ['Starting price', money(creator.startingPrice)],
                  ['Review note', creator.reviewNote ?? '—'],
                ]}
              />
              {creator.socialAccounts.length > 0 && (
                <ul className="mt-4 space-y-1.5 text-[13px]">
                  {creator.socialAccounts.map((s) => (
                    <li key={s.id} className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{PLATFORM_LABELS[s.platform]} @{s.handle}</span>
                      <span className="text-muted">{num(s.followers)} followers</span>
                      <MetricSourceBadge source={s.source} />
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          )}
          <Card title={`Deals (${deals.length})`} id="deals" bodyClassName="p-0">
            {deals.length === 0 ? (
              <p className="px-4 py-4 text-[13px] text-muted">No deals.</p>
            ) : (
              <table className="dt">
                <thead>
                  <tr>
                    <th>Reference</th>
                    <th>Status</th>
                    <th>Counterpart</th>
                    <th className="num">Price</th>
                    <th>Updated</th>
                  </tr>
                </thead>
                <tbody>
                  {deals.map((d) => (
                    <tr key={d.id}>
                      <td><Link className="link" href={`/deals/${d.id}`}>{d.reference}</Link></td>
                      <td><DealStatusChip status={d.status} /></td>
                      <td>{d.counterpart.name}</td>
                      <td className="num">{money(d.price)}</td>
                      <td className="whitespace-nowrap text-muted">{fmtDateTime(d.updatedAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
        </div>
        <aside className="space-y-5">
          <Card title="Account" id="account">
            <KV
              items={[
                ['User ID', <Mono key="id">{user.id}</Mono>],
                ['Role', humanize(user.role)],
                ['Email verified', user.emailVerified ? 'Yes' : 'No'],
                ['Phone', user.phone ?? '—'],
                ['MFA', user.mfaEnabled ? 'Enabled' : 'Off'],
                ['Joined', fmtDateTime(user.createdAt)],
                ['Deletion requested', fmtDateTime(user.deletionRequestedAt)],
                ...(isStaff ? ([['Permissions', user.permissions.join(', ') || 'Role defaults']] as [string, string][]) : []),
              ]}
            />
          </Card>
          <NotesCard notes={notes} subjectType="user" subjectId={user.id} />
        </aside>
      </div>
    </>
  );
}
