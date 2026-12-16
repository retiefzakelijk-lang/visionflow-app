import type { Metadata } from 'next';
import { ReviewWorkflowForm } from '@/components/settings-forms';
import { ErrorState } from '@/components/ui';
import type { SettingsResponse } from '@/lib/admin-types';
import { apiGet } from '@/lib/server-api';
import { Section } from '../section';

export const metadata: Metadata = { title: 'Review workflow' };

export default async function ReviewWorkflowPage() {
  const res = await apiGet<SettingsResponse>('/v1/admin/settings');
  if (!res.ok) return <ErrorState error={res.error} status={res.status} />;
  return (
    <Section title="Review workflow" description="Timing for content review and offers.">
      <ReviewWorkflowForm current={res.data.reviewWorkflow} />
    </Section>
  );
}
