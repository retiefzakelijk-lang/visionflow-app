import type { Metadata } from 'next';
import { OpenPrivateFile } from '@/components/actions';
import { LegalReviewActions } from '@/components/review-actions';
import { Card, EmptyState, ErrorState, PageHeader, SampleBadge, TableCard } from '@/components/ui';
import type { LegalQueueItem } from '@/lib/admin-types';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { apiGet } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Legal verification' };

const KIND: Record<string, string> = {
  trade_licence: 'Trade licence',
  signatory_id: 'Signatory ID',
  vat_certificate: 'VAT certificate',
  identity: 'ID document',
  freelance_licence: 'Licence or freelance permit',
};

function Line({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <div className="text-[12px]">
      <span className="text-muted">{label}: </span>
      <span className={value ? '' : 'text-muted'}>{value || 'Not given'}</span>
    </div>
  );
}

export default async function VerificationPage() {
  const res = await apiGet<{ items: LegalQueueItem[] }>('/v1/admin/queues/legal');
  return (
    <>
      <PageHeader
        title="Legal verification"
        description="Trade licences from businesses and identity details from creators, waiting for a decision. Check each detail against the document. Documents are private: each view opens a short-lived link and is recorded in the audit log."
      />
      {!res.ok ? (
        <ErrorState error={res.error} status={res.status} />
      ) : res.data.items.length === 0 ? (
        <Card>
          <EmptyState title="Nothing to verify">No businesses or creators are waiting for a decision.</EmptyState>
        </Card>
      ) : (
        <TableCard>
          <table className="dt">
            <thead>
              <tr>
                <th>Who</th>
                <th>Details given</th>
                <th>Documents</th>
                <th>Submitted</th>
                <th>Decision</th>
              </tr>
            </thead>
            <tbody>
              {res.data.items.map((i) => {
                const b = i.legal.business;
                const c = i.legal.creator;
                return (
                  <tr key={`${i.type}-${i.id}`}>
                    <td className="wrap min-w-[160px]">
                      <div className="flex items-center gap-2 font-medium">
                        {i.name} <SampleBadge show={i.isDemo} />
                      </div>
                      <p className="text-[12px] text-muted">{i.type === 'business' ? 'Business' : 'Creator'}</p>
                      {i.legal.uaePass.linked && (
                        <p className="text-[12px] text-muted">UAE PASS linked ({i.legal.uaePass.verified ? 'Emirates ID verified' : 'not verified'})</p>
                      )}
                    </td>
                    <td className="wrap min-w-[260px]">
                      {b && (
                        <>
                          <Line label="Legal name" value={b.legalName} />
                          <Line label="Licence number" value={b.tradeLicenceNumber} />
                          <Line label="Issued by" value={b.licenceAuthority} />
                          <Line label="Expires" value={b.licenceExpiresOn ? `${fmtDate(b.licenceExpiresOn)}${b.licenceExpired ? ' (expired)' : ''}` : null} />
                          <Line label="Signatory" value={[b.signatoryName, b.signatoryRole].filter(Boolean).join(', ')} />
                          <Line label="TRN" value={b.trn} />
                        </>
                      )}
                      {c && (
                        <>
                          <Line label="Legal name" value={c.legalName} />
                          <Line label="Date of birth" value={c.dateOfBirth ? fmtDate(c.dateOfBirth) : null} />
                          <Line label="Residency" value={c.residency === 'visitor' ? 'Visitor' : c.residency === 'resident' ? 'UAE resident' : null} />
                          <Line label="Proof of identity" value={c.idType === 'emirates_id' ? 'Emirates ID' : c.idType === 'passport' ? 'Passport' : c.idType === 'uae_pass' ? 'UAE PASS' : null} />
                          <Line label="Advertiser permit" value={c.permitStatus.replace(/_/g, ' ')} />
                          <Line label="Licence" value={[c.licenceNumber, c.licenceAuthority].filter(Boolean).join(', ')} />
                          <Line label="TRN" value={c.trn} />
                        </>
                      )}
                    </td>
                    <td>
                      <div className="flex flex-col items-start gap-1.5">
                        {i.legal.documents.length === 0 && <span className="text-muted">None</span>}
                        {i.legal.documents.map((d) => (
                          <OpenPrivateFile key={d.id} path={`/v1/admin/verification-documents/${d.id}/open`} label={KIND[d.kind] ?? d.kind} permission="users.review" />
                        ))}
                      </div>
                    </td>
                    <td className="whitespace-nowrap text-muted">{fmtDateTime(i.submittedAt)}</td>
                    <td><LegalReviewActions type={i.type} id={i.id} name={i.name} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </TableCard>
      )}
    </>
  );
}
