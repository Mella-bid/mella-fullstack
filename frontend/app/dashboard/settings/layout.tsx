import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { SettingsNav } from '@/components/dashboard/settings-nav';
import { PageHeader } from '@/components/dashboard/page-header';

export default async function SettingsLayout({ children }: { children: ReactNode }) {
  const t = await getTranslations('dash.settings');
  return (
    <>
      <PageHeader title={t('title')} description={t('description')} />
      <SettingsNav />
      <div className="mt-6 space-y-6">{children}</div>
    </>
  );
}
