import type { Metadata } from 'next';
import { CategoryRowForm } from '@/components/settings-forms';
import { Card, ErrorState } from '@/components/ui';
import type { CategoryRow } from '@/lib/admin-types';
import { apiGet } from '@/lib/server-api';
import { Section } from '../section';

export const metadata: Metadata = { title: 'Categories' };

export default async function CategoriesPage() {
  const res = await apiGet<{ items: CategoryRow[] }>('/v1/admin/categories');
  if (!res.ok) return <ErrorState error={res.error} status={res.status} />;
  return (
    <Section title="Categories" description="Creator niches and business categories used in discovery. Inactive categories are hidden from new profiles.">
      <div className="space-y-5">
        <div className="card divide-y divide-line">
          <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_80px_auto_auto] gap-3 bg-[#fcfbf8] px-4 py-2 text-[11px] font-semibold uppercase tracking-wider text-muted">
            <span>Slug</span>
            <span>Name</span>
            <span>Position</span>
            <span>Visibility</span>
            <span />
          </div>
          {res.data.items.map((c) => (
            <CategoryRowForm key={c.slug} category={c} />
          ))}
        </div>
        <Card title="Add a category" id="add">
          <div className="-mx-4 -my-2.5">
            <CategoryRowForm />
          </div>
        </Card>
      </div>
    </Section>
  );
}
