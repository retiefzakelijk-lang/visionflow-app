import type { ReactNode } from 'react';
import { SettingsNav } from '@/components/settings-nav';
import { PageHeader } from '@/components/ui';

export default function SettingsLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <PageHeader title="Settings" description="Platform configuration. Every change is permission-checked and recorded in the audit log." />
      <div className="grid gap-6 lg:grid-cols-[220px_minmax(0,1fr)]">
        <SettingsNav />
        <div className="min-w-0">{children}</div>
      </div>
    </>
  );
}
