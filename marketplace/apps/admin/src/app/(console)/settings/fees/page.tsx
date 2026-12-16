import type { Metadata } from 'next';
import { FeeSettingsForm } from '@/components/fee-settings-form';
import { ErrorState } from '@/components/ui';
import type { SettingsResponse } from '@/lib/admin-types';
import { apiGet } from '@/lib/server-api';
import { Section } from '../section';

export const metadata: Metadata = { title: 'Commission and fees' };

export default async function FeesPage() {
  const res = await apiGet<SettingsResponse>('/v1/admin/settings');
  if (!res.ok) return <ErrorState error={res.error} status={res.status} />;
  return (
    <Section title="Commission and fees" description="One fee mode applies across the marketplace. The preview uses the shared fee calculator, so it matches what checkout will charge.">
      <FeeSettingsForm current={res.data.fees} />
    </Section>
  );
}
