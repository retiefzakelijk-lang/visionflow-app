import type { Metadata } from 'next';
import { DEFAULT_PERMISSIONS } from '@cm/shared';
import { ErrorState, StatusChip, TableCard } from '@/components/ui';
import type { StaffRow } from '@/lib/admin-types';
import { apiGet } from '@/lib/server-api';
import { Section } from '../section';

export const metadata: Metadata = { title: 'Staff and permissions' };

export default async function StaffPage() {
  const res = await apiGet<{ items: StaffRow[]; allPermissions: string[] }>('/v1/admin/staff');
  if (!res.ok) return <ErrorState error={res.error} status={res.status} />;
  return (
    <Section title="Staff and permissions" description="Role defaults plus permissions granted to each account. Financial permissions are never part of the support role.">
      <TableCard>
        <table className="dt">
          <thead>
            <tr>
              <th>Name</th>
              <th>Email</th>
              <th>Role</th>
              <th>MFA</th>
              <th>Status</th>
              <th>Permissions</th>
            </tr>
          </thead>
          <tbody>
            {res.data.items.map((s) => {
              const defaults = DEFAULT_PERMISSIONS[s.role] ?? [];
              return (
                <tr key={s.id}>
                  <td className="font-medium">{s.full_name}</td>
                  <td className="text-muted">{s.email}</td>
                  <td>{s.role === 'admin' ? 'Administrator' : 'Support agent'}</td>
                  <td>{s.mfa_enabled ? <StatusChip status="enabled" label="Enabled" /> : <StatusChip status="failed" label="Not set up" />}</td>
                  <td><StatusChip status={s.status} /></td>
                  <td>
                    <div className="flex max-w-xl flex-wrap gap-1">
                      {res.data.allPermissions.map((p) => {
                        const has = defaults.includes(p as never) || s.permissions.includes(p);
                        return has ? (
                          <span key={p} className={`rounded-md border px-1.5 py-0.5 font-mono text-[10.5px] ${s.permissions.includes(p) ? 'border-[#d5dee8] bg-info-bg text-navy-900' : 'border-line bg-cream-50 text-[#33414e]'}`} title={s.permissions.includes(p) ? 'Granted to this account' : 'Role default'}>
                            {p}
                          </span>
                        ) : null;
                      })}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </TableCard>
    </Section>
  );
}
