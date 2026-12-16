import Link from 'next/link';
import type { ReactNode } from 'react';
import { CheckCircle2, Circle, CircleDot, ExternalLink, FileText, Paperclip } from 'lucide-react';
import {
  DELIVERABLE_LABELS, PLATFORM_LABELS, type DealDetailDTO, type DeliverableType, type Platform,
} from '@cm/shared';
import type { AdminDealResponse, AdminNote } from '@/lib/admin-types';
import { fmtDateTime, humanize, money, num } from '@/lib/format';
import { NoteForm } from './note-form';
export { QuoteBreakdown } from './quote';
import { Card, Chip, DealStatusChip, EmptyState, KV, MetricSourceBadge, StatusChip } from './ui';

export function TermsCard({ deal }: { deal: DealDetailDTO }) {
  const t = deal.agreedTerms ?? deal.activeOffer?.terms ?? null;
  return (
    <Card title={deal.agreedTerms ? 'Agreed terms' : 'Current offer terms'} id="terms">
      {!t ? (
        <p className="text-[13px] text-muted">No terms have been proposed yet.</p>
      ) : (
        <KV
          items={[
            ['Deliverable', `${t.quantity} × ${DELIVERABLE_LABELS[t.deliverableType as DeliverableType] ?? humanize(t.deliverableType)}`],
            ['Platform', PLATFORM_LABELS[t.platform as Platform] ?? t.platform],
            ['Delivery', t.deliveryMode === 'posted' ? "Posted on the creator's channel" : 'UGC asset only (not posted)'],
            ['Price', <span key="p" className="font-semibold">{money(t.price)}</span>],
            ['Deadline', `${t.deadlineDays} days after payment`],
            ['Revisions', `${deal.revisionsUsed} of ${t.revisionsIncluded} used`],
            ['Max duration', t.maxDurationSeconds ? `${t.maxDurationSeconds} seconds` : '—'],
            ['Usage rights', t.usageRights],
            ['Disclosure', t.disclosureText || '—'],
            ['Brand tags', t.brandTags?.length ? t.brandTags.map((x) => `@${x}`).join(' ') : '—'],
            ['Hashtags', t.hashtags?.length ? t.hashtags.map((x) => `#${x}`).join(' ') : '—'],
            ['Brief', t.productDetails || '—'],
          ]}
        />
      )}
      {deal.offerVersions.length > 1 && (
        <details className="mt-4">
          <summary className="cursor-pointer text-[12.5px] font-semibold text-navy-900">Offer history ({deal.offerVersions.length} versions)</summary>
          <table className="dt mt-2">
            <thead>
              <tr>
                <th>Version</th>
                <th>From</th>
                <th>Status</th>
                <th className="num">Price</th>
                <th>Sent</th>
              </tr>
            </thead>
            <tbody>
              {deal.offerVersions.map((v) => (
                <tr key={v.id}>
                  <td>v{v.version}</td>
                  <td>{humanize(v.senderRole)}</td>
                  <td><StatusChip status={v.status} /></td>
                  <td className="num">{money(v.terms.price)}</td>
                  <td className="text-muted">{fmtDateTime(v.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}
    </Card>
  );
}

export function TimelineCard({ deal }: { deal: DealDetailDTO }) {
  return (
    <Card title="Progress" id="progress">
      <ol className="flex flex-wrap gap-x-1 gap-y-3">
        {deal.timeline.map((s, i) => (
          <li key={s.key} className="flex items-center gap-1.5 text-[12.5px]">
            {s.state === 'done' ? (
              <CheckCircle2 aria-hidden className="size-4 text-success" />
            ) : s.state === 'current' ? (
              <CircleDot aria-hidden className="size-4 text-coral-500" />
            ) : (
              <Circle aria-hidden className="size-4 text-line-strong" />
            )}
            <span className={s.state === 'upcoming' ? 'text-muted' : s.state === 'current' ? 'font-semibold text-navy-900' : 'text-ink'}>
              {s.label}
              <span className="sr-only"> ({s.state})</span>
            </span>
            {i < deal.timeline.length - 1 && <span aria-hidden className="mx-1 h-px w-4 bg-line-strong" />}
          </li>
        ))}
      </ol>
    </Card>
  );
}

export function SubmissionsCard({ deal }: { deal: DealDetailDTO }) {
  return (
    <Card title={`Content submissions (${deal.submissions.length})`} id="submissions" bodyClassName="p-0">
      {deal.submissions.length === 0 ? (
        <p className="px-4 py-4 text-[13px] text-muted">No content has been submitted yet.</p>
      ) : (
        <ul className="divide-y divide-line">
          {deal.submissions.map((s) => (
            <li key={s.id} className="px-4 py-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-navy-900">Version {s.version}</span>
                <StatusChip status={s.status} />
                <span className="text-[12px] text-muted">{fmtDateTime(s.createdAt)}</span>
              </div>
              {s.caption && <p className="mt-1.5 text-[13px]">“{s.caption}”</p>}
              {s.note && <p className="mt-1 text-[12.5px] text-muted">Creator note: {s.note}</p>}
              {s.files.length > 0 && (
                <ul className="mt-2 flex flex-wrap gap-2">
                  {s.files.map((f) => (
                    <li key={f.id}>
                      {f.url ? (
                        <a href={f.url} target="_blank" rel="noopener noreferrer" className="btn btn-secondary btn-sm">
                          <Paperclip aria-hidden className="size-3.5" /> {f.fileName}
                          <span className="text-muted">({Math.max(1, Math.round(f.sizeBytes / 1024))} KB)</span>
                        </a>
                      ) : (
                        <span className="text-[12px] text-muted">{f.fileName} (unavailable)</span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {s.reviews.length > 0 && (
                <ul className="mt-2 space-y-1.5 border-s-2 border-line ps-3">
                  {s.reviews.map((r) => (
                    <li key={r.id} className="text-[12.5px]">
                      <span className="font-semibold">{humanize(r.reviewerRole)}</span> · {humanize(r.decision)} · <span className="text-muted">{fmtDateTime(r.createdAt)}</span>
                      {r.failedItems.length > 0 && <span className="text-danger"> · Failed: {r.failedItems.map(humanize).join(', ')}</span>}
                      {r.comment && <p className="text-muted">{r.comment}</p>}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export function PostLinksCard({ deal }: { deal: DealDetailDTO }) {
  if (deal.deliveryMode !== 'posted' && deal.postLinks.length === 0) return null;
  return (
    <Card title="Live post links" id="posts" bodyClassName="p-0">
      {deal.postLinks.length === 0 ? (
        <p className="px-4 py-4 text-[13px] text-muted">No live post has been submitted yet.</p>
      ) : (
        <table className="dt">
          <thead>
            <tr>
              <th>Link</th>
              <th>Platform</th>
              <th>Status</th>
              <th>Posted</th>
              <th>Evidence</th>
            </tr>
          </thead>
          <tbody>
            {deal.postLinks.map((p) => (
              <tr key={p.id}>
                <td className="max-w-[260px] truncate">
                  <a href={p.url} target="_blank" rel="noopener noreferrer nofollow" className="link inline-flex items-center gap-1">
                    {p.url.replace(/^https?:\/\//, '')} <ExternalLink aria-hidden className="size-3" />
                  </a>
                </td>
                <td>{PLATFORM_LABELS[p.platform] ?? p.platform}</td>
                <td><StatusChip status={p.status} /></td>
                <td className="text-muted">{fmtDateTime(p.postedAt)}</td>
                <td>
                  {p.evidence.length === 0
                    ? '—'
                    : p.evidence.map((e, i) =>
                        e.url ? (
                          <a key={e.id} href={e.url} target="_blank" rel="noopener noreferrer" className="link me-2">
                            File {i + 1}
                          </a>
                        ) : null,
                      )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Card>
  );
}

export function MetricsCard({ deal }: { deal: DealDetailDTO }) {
  return (
    <Card title="Post metrics" id="metrics" bodyClassName="p-0">
      {deal.metrics.length === 0 ? (
        <p className="px-4 py-4 text-[13px] text-muted">No metrics have been submitted for this deal.</p>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="dt">
              <thead>
                <tr>
                  <th>Source</th>
                  <th className="num">Views</th>
                  <th className="num">Likes</th>
                  <th className="num">Comments</th>
                  <th className="num">Saves</th>
                  <th className="num">Shares</th>
                  <th className="num">Code uses</th>
                  <th className="num">Clicks</th>
                  <th>Captured</th>
                  <th>Evidence</th>
                </tr>
              </thead>
              <tbody>
                {deal.metrics.map((m) => (
                  <tr key={m.id}>
                    <td><MetricSourceBadge source={m.source} /></td>
                    <td className="num">{num(m.views)}</td>
                    <td className="num">{num(m.likes)}</td>
                    <td className="num">{num(m.comments)}</td>
                    <td className="num">{num(m.saves)}</td>
                    <td className="num">{num(m.shares)}</td>
                    <td className="num">{num(m.promoCodeUses)}</td>
                    <td className="num">{num(m.linkClicks)}</td>
                    <td className="whitespace-nowrap text-muted">{fmtDateTime(m.capturedAt)}</td>
                    <td>{m.hasEvidence ? 'Attached' : 'None'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="border-t border-line px-4 py-2 text-[12px] text-muted">Creator-provided figures are shown as submitted and are not verified by the platform.</p>
        </>
      )}
    </Card>
  );
}

export function ActivityCard({ activity }: { activity: AdminDealResponse['activity'] }) {
  return (
    <Card title="Activity" id="activity">
      {activity.length === 0 ? (
        <p className="text-[13px] text-muted">No activity recorded.</p>
      ) : (
        <ol className="relative space-y-3 border-s border-line ps-4">
          {activity.map((a) => (
            <li key={a.id} className="relative">
              <span aria-hidden className="absolute -start-[21px] top-1.5 size-2.5 rounded-full border-2 border-white bg-navy-900" />
              <p className="text-[13px]">{a.description}</p>
              <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[12px] text-muted">
                <span>{fmtDateTime(a.createdAt)}</span>·<span>{humanize(a.actorRole)}</span>
                {a.fromStatus && a.toStatus && a.fromStatus !== a.toStatus && (
                  <>
                    · <DealStatusChip status={a.fromStatus} /> → <DealStatusChip status={a.toStatus} />
                  </>
                )}
              </p>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}

export function MessagesCard({ messages }: { messages: AdminDealResponse['messages'] }) {
  return (
    <Card title={`Deal conversation (${messages.length})`} id="messages">
      {messages.length === 0 ? (
        <p className="text-[13px] text-muted">No messages.</p>
      ) : (
        <details>
          <summary className="cursor-pointer text-[12.5px] font-semibold text-navy-900">Show messages</summary>
          <ul className="mt-3 max-h-[420px] space-y-2 overflow-y-auto pe-1">
            {messages.map((m) => (
              <li key={m.id} className={`rounded-[10px] border px-3 py-2 text-[13px] ${m.kind === 'system' ? 'border-dashed border-line bg-cream-50 text-muted' : 'border-line bg-white'}`}>
                <p className="mb-0.5 flex items-center gap-2 text-[11.5px] text-muted">
                  <span className="font-semibold text-ink">{humanize(m.senderRole)}</span>
                  {fmtDateTime(m.createdAt)}
                  {m.reported && <Chip tone="danger">Reported</Chip>}
                </p>
                {m.body}
              </li>
            ))}
          </ul>
        </details>
      )}
    </Card>
  );
}

export function LedgerCard({ ledger }: { ledger: AdminDealResponse['ledger'] }) {
  return (
    <Card title="Ledger" id="ledger" bodyClassName="p-0">
      {ledger.length === 0 ? (
        <p className="px-4 py-4 text-[13px] text-muted">No ledger entries. Entries are written only after the provider confirms money movement.</p>
      ) : (
        <table className="dt">
          <thead>
            <tr>
              <th>Account</th>
              <th>Entry</th>
              <th>Direction</th>
              <th className="num">Amount</th>
              <th>Source</th>
              <th>Recorded</th>
            </tr>
          </thead>
          <tbody>
            {ledger.map((l) => (
              <tr key={l.id}>
                <td className="font-mono text-[12px]">{l.account}</td>
                <td>{humanize(l.entryType)}</td>
                <td>{humanize(l.direction)}</td>
                <td className="num">{money(l.amount)}</td>
                <td className="text-muted">{humanize(l.source)}</td>
                <td className="whitespace-nowrap text-muted">{fmtDateTime(l.createdAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Card>
  );
}

export function NotesCard({ notes, subjectType, subjectId }: { notes: AdminNote[]; subjectType: 'user' | 'deal' | 'dispute' | 'ticket'; subjectId: string }) {
  return (
    <Card title="Internal notes" id="notes">
      {notes.length > 0 && (
        <ul className="mb-4 space-y-2">
          {notes.map((n) => (
            <li key={n.id} className="rounded-[10px] border border-line bg-cream-50 px-3 py-2 text-[13px]">
              <p className="whitespace-pre-wrap">{n.body}</p>
              <p className="mt-1 text-[11.5px] text-muted">
                {n.author} · {fmtDateTime(n.createdAt)}
              </p>
            </li>
          ))}
        </ul>
      )}
      <NoteForm subjectType={subjectType} subjectId={subjectId} />
    </Card>
  );
}

export function PartiesCard({ deal }: { deal: DealDetailDTO }) {
  return (
    <Card title="Parties" id="parties">
      <KV
        items={[
          [
            'Business',
            <span key="b" className="inline-flex items-center gap-1.5">
              {deal.business.name} {deal.business.verified && <Chip tone="success">Verified business</Chip>}
            </span>,
          ],
          [
            'Creator',
            <span key="c" className="inline-flex items-center gap-1.5">
              {deal.creator.name} {deal.creator.verified && <Chip tone="success">Profile verified</Chip>}
            </span>,
          ],
          ['Waiting on', deal.pendingOnRole ? humanize(deal.pendingOnRole) : '—'],
          ['Deadline', fmtDateTime(deal.deadlineAt)],
          ['Funded', fmtDateTime(deal.fundedAt)],
        ]}
      />
      <p className="mt-3 text-[12px] text-muted">
        Search <Link className="link" href={`/users?q=${encodeURIComponent(deal.business.name)}`}>business account</Link> ·{' '}
        <Link className="link" href={`/users?q=${encodeURIComponent(deal.creator.name)}`}>creator account</Link>
      </p>
    </Card>
  );
}

export function NoData({ children }: { children: ReactNode }) {
  return <EmptyState title="Nothing here yet" icon={<FileText aria-hidden className="size-5" />}>{children}</EmptyState>;
}
