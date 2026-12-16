import Link from 'next/link';
import type { Metadata } from 'next';
import type { AdminUserRow, Page } from '@cm/shared';
import { FilterForm, FilterInput, FilterSelect } from '@/components/filters';
import { EmptyState, ErrorState, PageHeader, Pagination, SampleBadge, StatusChip, TableCard } from '@/components/ui';
import { fmtDateTime, humanize, qs } from '@/lib/format';
import { apiGet } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Users' };
const LIMIT = 25;
const ROLES = ['business', 'creator', 'admin', 'support'] as const;
const STATUSES = ['active', 'restricted', 'suspended', 'deleted', 'pending_review', 'needs_changes', 'incomplete'];

export default async function UsersPage({ searchParams }: { searchParams: Promise<{ q?: string; role?: string; status?: string; cursor?: string }> }) {
  const sp = await searchParams;
  const q = sp.q?.trim().slice(0, 100) || undefined;
  const role = ROLES.find((r) => r === sp.role);
  const status = STATUSES.find((s) => s === sp.status);
  const cursor = Math.max(0, Number(sp.cursor) || 0);
  const res = await apiGet<Page<AdminUserRow>>(`/v1/admin/users${qs({ q, role, status, cursor, limit: LIMIT })}`);
  const base = { q, role, status };
  return (
    <>
      <PageHeader title="Users" description="Search by name, email, user ID, business name or creator handle." />
      {!res.ok ? (
        <ErrorState error={res.error} status={res.status} />
      ) : (
        <TableCard
          toolbar={
            <FilterForm action="/users" resetHref="/users">
              <FilterInput name="q" label="Search" value={q} placeholder="Name, email, ID, business or @handle" width="w-80" />
              <FilterSelect name="role" label="Role" value={role} options={ROLES.map((r) => ({ value: r, label: humanize(r) }))} allLabel="All roles" />
              <FilterSelect name="status" label="Account or profile status" value={status} options={STATUSES.map((s) => ({ value: s, label: humanize(s) }))} allLabel="Any status" />
            </FilterForm>
          }
          footer={
            <Pagination
              summary={`Showing ${res.data.items.length ? cursor + 1 : 0}–${cursor + res.data.items.length}`}
              prevHref={cursor > 0 ? `/users${qs({ ...base, cursor: Math.max(0, cursor - LIMIT) })}` : null}
              nextHref={res.data.nextCursor !== null ? `/users${qs({ ...base, cursor: res.data.nextCursor })}` : null}
            />
          }
        >
          {res.data.items.length === 0 ? (
            <EmptyState title="No users match">Try a shorter search or clear the filters.</EmptyState>
          ) : (
            <table className="dt">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Email</th>
                  <th>Role</th>
                  <th>Account</th>
                  <th>Profile</th>
                  <th>Profile status</th>
                  <th>Handle</th>
                  <th>Joined</th>
                </tr>
              </thead>
              <tbody>
                {res.data.items.map((u) => (
                  <tr key={u.id}>
                    <td>
                      <div className="flex items-center gap-2">
                        <Link href={`/users/${u.id}`} className="link">
                          {u.fullName}
                        </Link>
                        <SampleBadge show={u.isDemo} />
                      </div>
                    </td>
                    <td className="text-muted">{u.email}</td>
                    <td>{humanize(u.role)}</td>
                    <td><StatusChip status={u.status} /></td>
                    <td>{u.profileName ?? '—'}</td>
                    <td>{u.profileStatus ? <StatusChip status={u.profileStatus} /> : '—'}</td>
                    <td className="text-muted">{u.handle ? `@${u.handle}` : '—'}</td>
                    <td className="whitespace-nowrap text-muted">{fmtDateTime(u.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </TableCard>
      )}
    </>
  );
}
