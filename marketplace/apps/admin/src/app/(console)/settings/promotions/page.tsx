import type { Metadata } from 'next';
import { PromotionEditor } from '@/components/settings-forms';
import { EmptyState, ErrorState, StatusChip, TableCard } from '@/components/ui';
import type { PromotionRow } from '@/lib/admin-types';
import { fmtDateTime, humanize, money } from '@/lib/format';
import { apiGet } from '@/lib/server-api';
import { Section } from '../section';

export const metadata: Metadata = { title: 'Free-tier promotions' };

export default async function PromotionsPage() {
  const res = await apiGet<{ items: PromotionRow[] }>('/v1/admin/promotions');
  if (!res.ok) return <ErrorState error={res.error} status={res.status} />;
  return (
    <Section
      title="Free-tier promotions"
      description="Waive the platform fee for a limited number of early accounts. Waived amounts are tracked per redemption."
      actions={<PromotionEditor />}
    >
      <TableCard>
        {res.data.items.length === 0 ? (
          <EmptyState title="No promotions yet">Create one to offer no commission on eligible first deals.</EmptyState>
        ) : (
          <table className="dt">
            <thead>
              <tr>
                <th>Name</th>
                <th>Side</th>
                <th>Status</th>
                <th className="num">Enrolled</th>
                <th className="num">Deals each</th>
                <th className="num">Redemptions</th>
                <th className="num">Fees waived</th>
                <th>Runs</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {res.data.items.map((p) => (
                <tr key={p.id}>
                  <td className="font-medium">{p.name}</td>
                  <td>{humanize(p.side)}</td>
                  <td><StatusChip status={p.active ? 'active' : 'inactive'} label={p.active ? 'Active' : 'Inactive'} /></td>
                  <td className="num">{p.enrolled} / {p.max_participants}</td>
                  <td className="num">{p.max_deals_per_participant}</td>
                  <td className="num">{p.redemptions}</td>
                  <td className="num">{money(p.amount_waived)}</td>
                  <td className="whitespace-nowrap text-muted">{fmtDateTime(p.starts_at)} – {fmtDateTime(p.ends_at)}</td>
                  <td className="text-end"><PromotionEditor promotion={p} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </TableCard>
    </Section>
  );
}
