import type { Metadata } from 'next';
import { FeatureFlagToggle } from '@/components/settings-forms';
import { ErrorState } from '@/components/ui';
import type { SettingsResponse } from '@/lib/admin-types';
import { apiGet } from '@/lib/server-api';
import { Section } from '../section';

export const metadata: Metadata = { title: 'Feature flags' };

export default async function FlagsPage() {
  const res = await apiGet<SettingsResponse>('/v1/admin/settings');
  if (!res.ok) return <ErrorState error={res.error} status={res.status} />;
  return (
    <Section title="Feature flags" description="Changes take effect for apps on their next configuration refresh.">
      <div className="card divide-y divide-line">
        {res.data.featureFlagDetails.map((f) => (
          <FeatureFlagToggle key={f.key} flag={f} />
        ))}
      </div>
    </Section>
  );
}
