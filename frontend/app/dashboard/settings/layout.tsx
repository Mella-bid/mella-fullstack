import type { ReactNode } from 'react';
import { SettingsNav } from '@/components/dashboard/settings-nav';
import { PageHeader } from '@/components/dashboard/page-header';

export default function SettingsLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <PageHeader title="Settings" description="Manage your profile, sign-in security and the devices you’re signed in on." />
      <SettingsNav />
      <div className="mt-6 space-y-6">{children}</div>
    </>
  );
}
