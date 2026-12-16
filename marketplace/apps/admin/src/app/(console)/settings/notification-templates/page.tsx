import type { Metadata } from 'next';
import { TemplateForm } from '@/components/settings-forms';
import { ErrorState } from '@/components/ui';
import type { TemplateRow } from '@/lib/admin-types';
import { fmtDateTime, humanize } from '@/lib/format';
import { apiGet } from '@/lib/server-api';
import { Section } from '../section';

export const metadata: Metadata = { title: 'Notification templates' };

export default async function TemplatesPage() {
  const res = await apiGet<{ items: TemplateRow[] }>('/v1/admin/notification-templates');
  if (!res.ok) return <ErrorState error={res.error} status={res.status} />;
  return (
    <Section title="Notification templates" description="Push and in-app notification copy. Keep placeholders like {{reference}} intact.">
      <div className="card divide-y divide-line">
        {res.data.items.map((t) => (
          <details key={t.type} className="group px-4 py-3">
            <summary className="flex cursor-pointer items-center justify-between gap-3">
              <span>
                <span className="font-semibold text-navy-900">{humanize(t.type)}</span>
                <span className="block text-[12.5px] text-muted">{t.title} — {t.body}</span>
              </span>
              <span className="shrink-0 text-[11.5px] text-muted">Updated {fmtDateTime(t.updated_at)}</span>
            </summary>
            <div className="mt-3">
              <TemplateForm template={t} />
            </div>
          </details>
        ))}
      </div>
    </Section>
  );
}
