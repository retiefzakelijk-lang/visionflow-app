import type { ReactNode } from 'react';
import { Lock } from 'lucide-react';
import { Shell } from '@/components/shell';
import { StaffProvider } from '@/components/staff-context';
import { EmptyState, ErrorState } from '@/components/ui';
import { getPublicConfig, getStaff } from '@/lib/server-api';

export const dynamic = 'force-dynamic';

export default async function ConsoleLayout({ children }: { children: ReactNode }) {
  const [who, config] = await Promise.all([getStaff(), getPublicConfig()]);
  if (!who.ok) {
    const denied = who.status === 403;
    return (
      <main className="mx-auto max-w-lg px-6 py-20">
        {denied ? (
          <div className="card">
            <EmptyState title="This account cannot use the operations console" icon={<Lock aria-hidden className="size-5" />}>
              {who.error.message}.
            </EmptyState>
          </div>
        ) : (
          <ErrorState error={who.error} status={who.status} />
        )}
        <form action="/api/auth/logout" method="post" className="mt-4 text-center">
          <button className="btn btn-secondary" type="submit">Sign out</button>
        </form>
      </main>
    );
  }
  return (
    <StaffProvider staff={who.data} paymentMode={config?.paymentMode ?? 'unavailable'}>
      <Shell>{children}</Shell>
    </StaffProvider>
  );
}
