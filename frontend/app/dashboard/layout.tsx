import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { AnnouncementBanner } from '@/components/announcements/announcement-banner';
import { DashboardShell } from '@/components/dashboard/shell';
import { IntlProvider } from '@/components/i18n/intl-provider';
import { AuthProvider } from '@/hooks/use-auth';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('dash.meta');
  return { title: { default: t('dashboard'), template: '%s | Mella' }, robots: { index: false, follow: false } };
}

export default function DashboardLayout({ children }: { children: ReactNode }) {
  return (
    <IntlProvider area="dashboard">
      <AnnouncementBanner />
      <AuthProvider>
        <DashboardShell>{children}</DashboardShell>
      </AuthProvider>
    </IntlProvider>
  );
}
