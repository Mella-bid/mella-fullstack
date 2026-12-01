import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { AdminShell } from '@/components/admin/shell';
import { IntlProvider } from '@/components/i18n/intl-provider';
import { AuthProvider } from '@/hooks/use-auth';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('admin.meta');
  return { title: { default: t('admin'), template: `%s · ${t('admin')} | Mella` }, robots: { index: false, follow: false } };
}

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <IntlProvider area="admin">
      <AuthProvider>
        <AdminShell>{children}</AdminShell>
      </AuthProvider>
    </IntlProvider>
  );
}
