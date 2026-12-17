import type { Metadata } from 'next';
import { AssistantForm, ContentChecksForm, MatchingForm, PayoutReleaseForm } from '@/components/settings-forms';
import { Card, ErrorState } from '@/components/ui';
import type { SettingsResponse } from '@/lib/admin-types';
import { apiGet } from '@/lib/server-api';
import { Section } from '../section';

export const metadata: Metadata = { title: 'Content checks and cash out' };

export default async function ContentAndCashOutPage() {
  const res = await apiGet<SettingsResponse>('/v1/admin/settings');
  if (!res.ok) return <ErrorState error={res.error} status={res.status} />;
  return (
    <Section title="Content checks and cash out" description="Automatic checks on submitted content, and when creators can cash out approved work.">
      <div className="grid gap-5 xl:grid-cols-2">
        <Card title="Automatic content checks" id="checks">
          <ContentChecksForm current={res.data.contentChecks} aiConfigured={res.data.aiAdvisoryConfigured} />
        </Card>
        <Card title="Cash out" id="cash-out">
          <PayoutReleaseForm current={res.data.payoutRelease} />
        </Card>
        <Card title="Match assistant" id="matching">
          <MatchingForm current={res.data.matching} aiConfigured={res.data.aiAdvisoryConfigured} />
        </Card>
        <Card title="Help assistant" id="assistant">
          <AssistantForm current={res.data.assistant} aiConfigured={res.data.aiAdvisoryConfigured} />
        </Card>
      </div>
    </Section>
  );
}
