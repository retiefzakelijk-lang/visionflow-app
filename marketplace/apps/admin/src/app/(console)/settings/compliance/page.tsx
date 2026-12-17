import type { Metadata } from 'next';
import { CompanyLinksForm, ComplianceForm } from '@/components/settings-forms';
import { Card, ErrorState, KV } from '@/components/ui';
import type { SettingsResponse } from '@/lib/admin-types';
import { apiGet } from '@/lib/server-api';
import { Section } from '../section';

export const metadata: Metadata = { title: 'Compliance and legal' };

export default async function CompliancePage() {
  const res = await apiGet<SettingsResponse>('/v1/admin/settings');
  if (!res.ok) return <ErrorState error={res.error} status={res.status} />;
  const { compliance, legal, brand, provider, paymentMode } = res.data;
  const link = (u: string) => (
    <a className="link" href={u} target="_blank" rel="noopener noreferrer">
      {u}
    </a>
  );
  return (
    <Section title="Compliance and legal" description="Marketplace rules that depend on legal advice for the UAE.">
      <div className="grid gap-5 xl:grid-cols-2">
        <Card title="Marketplace rules" id="rules">
          <ComplianceForm current={compliance} />
        </Card>
        <div className="space-y-5">
          <Card title="Legal copy" id="legal">
            <KV
              items={[
                ['Terms', link(legal.termsUrl)],
                ['Privacy', link(legal.privacyUrl)],
                ['Refund policy', link(legal.refundPolicyUrl)],
                ['Disclosure guidance', legal.disclosureGuidance],
              ]}
            />
            <p className="mt-3 text-[12px] text-muted">Read-only here: the API&apos;s legal settings endpoint would drop fields it does not know about, so edits are made through a reviewed change.</p>
          </Card>
          <Card title="Company details and social links" id="company">
            <CompanyLinksForm brand={brand} legal={legal} />
          </Card>
          <Card title="Brand and payments" id="brand">
            <KV
              items={[
                ['Brand name', brand.name],
                ['Support email', brand.supportEmail],
                [
                  'Colours',
                  <span key="c" className="inline-flex items-center gap-2">
                    <span className="size-4 rounded border border-line" style={{ background: brand.primaryColor }} /> {brand.primaryColor}
                    <span className="size-4 rounded border border-line" style={{ background: brand.accentColor }} /> {brand.accentColor}
                  </span>,
                ],
                ['Payment provider', provider === 'mock' ? 'Sandbox test provider' : provider],
                ['Payment mode', paymentMode],
              ]}
            />
          </Card>
        </div>
      </div>
    </Section>
  );
}
