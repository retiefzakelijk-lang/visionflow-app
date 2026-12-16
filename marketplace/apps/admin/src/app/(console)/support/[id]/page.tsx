import Link from 'next/link';
import type { Metadata } from 'next';
import { SupportReplyForm } from '@/components/support-reply';
import { Card, DealStatusChip, ErrorState, KV, PageHeader, StatusChip, cx } from '@/components/ui';
import type { TicketDetail } from '@/lib/admin-types';
import { fmtDateTime, humanize, money } from '@/lib/format';
import { apiGet } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Support ticket' };

export default async function TicketPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const res = await apiGet<TicketDetail>(`/v1/admin/support/tickets/${encodeURIComponent(id)}`);
  if (!res.ok) {
    return (
      <>
        <PageHeader title="Support ticket" back={{ href: '/support', label: 'Support' }} />
        <ErrorState error={res.error} status={res.status} />
      </>
    );
  }
  const t = res.data;
  return (
    <>
      <PageHeader
        back={{ href: '/support', label: 'Support' }}
        title={
          <span className="inline-flex flex-wrap items-center gap-2.5">
            {t.reference} <StatusChip status={t.status} />
          </span>
        }
        description={t.subject}
      />
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-5">
          <Card title="Conversation" id="thread">
            {t.messages.length === 0 ? (
              <p className="text-[13px] text-muted">No messages yet.</p>
            ) : (
              <ol className="space-y-3">
                {t.messages.map((m) => {
                  const staff = m.authorRole === 'admin' || m.authorRole === 'support';
                  return (
                    <li
                      key={m.id}
                      className={cx(
                        'max-w-[85%] rounded-[14px] border px-3.5 py-2.5 text-[13.5px]',
                        m.internal ? 'ms-auto border-dashed border-[#efdcb8] bg-warning-bg/60' : staff ? 'ms-auto border-[#d5dee8] bg-info-bg' : 'border-line bg-white',
                      )}
                    >
                      <p className="mb-1 text-[11.5px] text-muted">
                        <span className="font-semibold text-ink">{m.authorName}</span> · {humanize(m.authorRole)} · {fmtDateTime(m.createdAt)}
                        {m.internal && <span className="font-semibold text-warning"> · Internal note</span>}
                      </p>
                      <p className="whitespace-pre-wrap">{m.body}</p>
                    </li>
                  );
                })}
              </ol>
            )}
          </Card>
          <Card title="Reply" id="reply">
            <SupportReplyForm ticketId={t.id} status={t.status} />
          </Card>
        </div>
        <aside className="space-y-5">
          <Card title="Ticket" id="ticket">
            <KV
              items={[
                ['Category', humanize(t.category)],
                ['Requester', t.requester.name],
                ['Email', t.requester.email],
                ['Opened', fmtDateTime(t.createdAt)],
                ['Updated', fmtDateTime(t.updatedAt)],
              ]}
            />
          </Card>
          {t.deal && (
            <Card title="Related deal" id="deal">
              <KV
                items={[
                  ['Reference', <Link key="r" className="link" href={`/deals/${t.deal.id}`}>{t.deal.reference}</Link>],
                  ['Status', <DealStatusChip key="s" status={t.deal.status} />],
                  ['Agreed price', money(t.deal.agreedPrice)],
                ]}
              />
              <p className="mt-2 text-[12px] text-muted">Support sees non-sensitive deal status only. Escalate payment, legal or dispute questions to an administrator.</p>
            </Card>
          )}
        </aside>
      </div>
    </>
  );
}
