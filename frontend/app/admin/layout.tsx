import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { AdminShell } from '@/components/admin/shell';
import { IntlProvider } from '@/components/i18n/intl-provider';

export const metadata: Metadata = { title: { default: 'Admin', template: '%s · Admin | Mella' }, robots: { index: false, follow: false } };

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <IntlProvider area="admin">
      <AdminShell>{children}</AdminShell>
    </IntlProvider>
  );
}
