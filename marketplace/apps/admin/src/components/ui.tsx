import Link from 'next/link';
import type { ReactNode } from 'react';
import { AlertTriangle, ChevronLeft, ChevronRight, FlaskConical, Inbox, Lock, SearchX } from 'lucide-react';
import { DEAL_STATUS_LABELS, METRIC_SOURCE_LABELS, type DealStatus, type MetricSource } from '@cm/shared';
import { humanize } from '@/lib/format';
import { mediaSrc } from '@/lib/media';
import type { ApiError } from '@/lib/types';
import { RetryButton } from './retry-button';

export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(' ');
}

export function PageHeader({ title, description, actions, back }: { title: ReactNode; description?: ReactNode; actions?: ReactNode; back?: { href: string; label: string } }) {
  return (
    <header className="mb-6">
      {back && (
        <Link href={back.href} className="mb-2 inline-flex items-center gap-1 text-[13px] font-medium text-muted hover:text-navy-900">
          <ChevronLeft aria-hidden className="size-4" />
          {back.label}
        </Link>
      )}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-[22px] font-semibold tracking-tight text-navy-900">{title}</h1>
          {description && <div className="mt-1 max-w-3xl text-[13px] text-muted">{description}</div>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </header>
  );
}

export function Card({ title, actions, children, className, bodyClassName, id }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; bodyClassName?: string; id?: string }) {
  return (
    <section className={cx('card', className)} aria-labelledby={id && title ? `${id}-title` : undefined}>
      {(title || actions) && (
        <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
          {title && (
            <h2 id={id ? `${id}-title` : undefined} className="text-[14px] font-semibold text-navy-900">
              {title}
            </h2>
          )}
          {actions && <div className="flex items-center gap-2">{actions}</div>}
        </div>
      )}
      <div className={bodyClassName ?? 'p-4'}>{children}</div>
    </section>
  );
}

export type Tone = 'neutral' | 'info' | 'success' | 'warning' | 'danger';

const TONE_CLASS: Record<Tone, string> = {
  neutral: 'bg-[#f1eee8] text-[#4a5561] border-[#e3ddd2]',
  info: 'bg-info-bg text-navy-900 border-[#d5dee8]',
  success: 'bg-success-bg text-success border-[#c7e3d8]',
  warning: 'bg-warning-bg text-warning border-[#efdcb8]',
  danger: 'bg-danger-bg text-danger border-[#efcfcf]',
};

const STATUS_TONES: Record<string, Tone> = {};
const assign = (tone: Tone, keys: string[]) => keys.forEach((k) => (STATUS_TONES[k] = tone));
assign('success', ['completed', 'content_approved', 'live_post_confirmed', 'payment_funded', 'succeeded', 'paid', 'payout_paid', 'active', 'verified', 'processed', 'resolved', 'approved', 'confirmed', 'enabled', 'published']);
assign('warning', [
  'offer_sent', 'counter_offered', 'accepted_pending_payment', 'payment_pending', 'content_submitted', 'business_review', 'changes_requested',
  'awaiting_live_post', 'live_post_submitted', 'payout_pending', 'payout_processing', 'pending', 'processing', 'checkout_created', 'requires_action',
  'pending_review', 'needs_changes', 'needs_information', 'open', 'under_review', 'pending_user', 'in_review', 'submitted', 'partially_refunded',
  'restricted', 'on_hold', 'escalated',
]);
assign('danger', ['disputed', 'failed', 'rejected', 'suspended', 'payout_failed', 'platform_flagged', 'flagged']);
assign('info', ['in_progress']);

export function toneFor(status: string | null | undefined): Tone {
  return (status && STATUS_TONES[status]) || 'neutral';
}

export function Chip({ tone = 'neutral', children, title, icon }: { tone?: Tone; children: ReactNode; title?: string; icon?: ReactNode }) {
  return (
    <span title={title} className={cx('inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-[1px] text-[11.5px] font-semibold leading-5', TONE_CLASS[tone])}>
      {icon}
      {children}
    </span>
  );
}

export function StatusChip({ status, label }: { status: string | null | undefined; label?: string }) {
  if (!status) return <span className="text-muted">—</span>;
  return <Chip tone={toneFor(status)}>{label ?? humanize(status)}</Chip>;
}

export function DealStatusChip({ status }: { status: DealStatus | string }) {
  const label = DEAL_STATUS_LABELS[status as DealStatus] ?? humanize(status);
  return <StatusChip status={status} label={label} />;
}

export function SampleBadge({ show = true }: { show?: boolean | null }) {
  if (!show) return null;
  return (
    <Chip tone="neutral" title="Seeded sample record for demonstration. Not real marketplace activity." icon={<FlaskConical aria-hidden className="size-3" />}>
      Sample data
    </Chip>
  );
}

/** Metric provenance. Only admin_verified is ever described as verified. */
export function MetricSourceBadge({ source }: { source: MetricSource | string | null | undefined }) {
  if (!source) return null;
  const label = METRIC_SOURCE_LABELS[source as MetricSource] ?? humanize(source);
  const tone: Tone = source === 'admin_verified' ? 'success' : source === 'platform_api' ? 'info' : 'warning';
  const title =
    source === 'creator_submitted'
      ? 'Entered by the creator. Not verified by the platform.'
      : source === 'platform_api'
        ? 'Read from the platform API.'
        : 'Checked by our team against evidence.';
  return (
    <Chip tone={tone} title={title}>
      {source === 'creator_submitted' ? 'Creator provided · unverified' : label}
    </Chip>
  );
}

export function KV({ items }: { items: [ReactNode, ReactNode][] }) {
  return (
    <dl className="kv">
      {items.map(([k, v], i) => (
        <div key={i} className="contents">
          <dt>{k}</dt>
          <dd>{v ?? '—'}</dd>
        </div>
      ))}
    </dl>
  );
}

export function EmptyState({ title, children, icon }: { title: string; children?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
      <div className="mb-3 grid size-10 place-items-center rounded-full bg-navy-50 text-navy-900">{icon ?? <Inbox aria-hidden className="size-5" />}</div>
      <p className="text-[14px] font-semibold text-navy-900">{title}</p>
      {children && <div className="mt-1 max-w-md text-[13px] text-muted">{children}</div>}
    </div>
  );
}

export function ErrorState({ error, status }: { error: ApiError; status?: number }) {
  if (error.code === 'PERMISSION_DENIED' || error.code === 'FORBIDDEN' || status === 403) {
    return (
      <div className="card">
        <EmptyState title="You don't have access to this area" icon={<Lock aria-hidden className="size-5" />}>
          {error.message}. Ask an administrator to grant the permission if you need it.
        </EmptyState>
      </div>
    );
  }
  if (status === 404) {
    return (
      <div className="card">
        <EmptyState title="Not found" icon={<SearchX aria-hidden className="size-5" />}>
          {error.message}. It may have been removed, or the link is wrong.
        </EmptyState>
      </div>
    );
  }
  return (
    <div className="card" role="alert">
      <EmptyState title="This page could not load" icon={<AlertTriangle aria-hidden className="size-5" />}>
        <p>{error.message}</p>
        <div className="mt-4">
          <RetryButton />
        </div>
      </EmptyState>
    </div>
  );
}

export function Tabs({ items, current, label }: { items: { href: string; label: string; value: string; count?: number }[]; current: string; label: string }) {
  return (
    <nav aria-label={label} className="mb-4 flex flex-wrap gap-1 border-b border-line">
      {items.map((t) => {
        const active = t.value === current;
        return (
          <Link
            key={t.value}
            href={t.href}
            aria-current={active ? 'page' : undefined}
            className={cx(
              '-mb-px inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-[13px] font-medium',
              active ? 'border-coral-500 text-navy-900' : 'border-transparent text-muted hover:text-navy-900',
            )}
          >
            {t.label}
            {t.count !== undefined && <span className="rounded-full bg-navy-50 px-1.5 text-[11px] font-semibold text-navy-900">{t.count}</span>}
          </Link>
        );
      })}
    </nav>
  );
}

export function Pagination({ prevHref, nextHref, summary }: { prevHref?: string | null; nextHref?: string | null; summary?: string }) {
  if (!prevHref && !nextHref) return null;
  return (
    <div className="flex items-center justify-between border-t border-line px-4 py-2.5 text-[12px] text-muted">
      <span>{summary}</span>
      <div className="flex gap-2">
        {prevHref ? (
          <Link className="btn btn-secondary btn-sm" href={prevHref}>
            <ChevronLeft aria-hidden className="size-3.5" /> Previous
          </Link>
        ) : (
          <span className="btn btn-secondary btn-sm" aria-disabled="true">
            <ChevronLeft aria-hidden className="size-3.5" /> Previous
          </span>
        )}
        {nextHref ? (
          <Link className="btn btn-secondary btn-sm" href={nextHref}>
            Next <ChevronRight aria-hidden className="size-3.5" />
          </Link>
        ) : (
          <span className="btn btn-secondary btn-sm" aria-disabled="true">
            Next <ChevronRight aria-hidden className="size-3.5" />
          </span>
        )}
      </div>
    </div>
  );
}

export function Avatar({ name, url, initials, size = 32 }: { name: string; url?: string | null; initials?: string; size?: number }) {
  const text = initials ?? name.split(/\s+/).map((p) => p[0]).join('').slice(0, 2).toUpperCase();
  const src = mediaSrc(url);
  return src ? (
    <img src={src} alt="" width={size} height={size} className="shrink-0 rounded-full border border-line object-cover" style={{ width: size, height: size }} />
  ) : (
    <span aria-hidden className="grid shrink-0 place-items-center rounded-full bg-navy-50 text-[11px] font-semibold text-navy-900" style={{ width: size, height: size }}>
      {text}
    </span>
  );
}

export function TableCard({ children, footer, toolbar }: { children: ReactNode; footer?: ReactNode; toolbar?: ReactNode }) {
  return (
    <div className="card overflow-hidden">
      {toolbar && <div className="flex flex-wrap items-end gap-3 border-b border-line px-4 py-3">{toolbar}</div>}
      <div className="overflow-x-auto">{children}</div>
      {footer}
    </div>
  );
}

export function Mono({ children }: { children: ReactNode }) {
  return <span className="font-mono text-[12px] text-muted">{children}</span>;
}
