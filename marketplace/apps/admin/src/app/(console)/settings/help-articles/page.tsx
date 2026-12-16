import type { Metadata } from 'next';
import { HelpArticleForm } from '@/components/settings-forms';
import { Card, Chip, ErrorState } from '@/components/ui';
import type { HelpArticleRow } from '@/lib/admin-types';
import { fmtDateTime, humanize } from '@/lib/format';
import { apiGet } from '@/lib/server-api';
import { Section } from '../section';

export const metadata: Metadata = { title: 'Help articles' };

export default async function HelpArticlesPage() {
  const res = await apiGet<{ items: HelpArticleRow[] }>('/v1/admin/help-articles');
  if (!res.ok) return <ErrorState error={res.error} status={res.status} />;
  return (
    <Section title="Help articles" description="Articles shown in the in-app help centre. Unpublished articles are visible to staff only.">
      <div className="space-y-5">
        <div className="card divide-y divide-line">
          {res.data.items.map((a) => (
            <details key={a.id} className="px-4 py-3">
              <summary className="flex cursor-pointer items-center justify-between gap-3">
                <span className="min-w-0">
                  <span className="font-semibold text-navy-900">{a.title}</span>
                  <span className="block text-[12px] text-muted">{humanize(a.category)} · /{a.slug}</span>
                </span>
                <span className="flex shrink-0 items-center gap-2 text-[11.5px] text-muted">
                  {a.published ? <Chip tone="success">Published</Chip> : <Chip>Draft</Chip>}
                  {fmtDateTime(a.updated_at)}
                </span>
              </summary>
              <div className="mt-3">
                <HelpArticleForm article={a} />
              </div>
            </details>
          ))}
        </div>
        <Card title="New article" id="new">
          <HelpArticleForm />
        </Card>
      </div>
    </Section>
  );
}
