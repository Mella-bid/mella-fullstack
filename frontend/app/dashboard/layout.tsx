import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { DashboardShell } from '@/components/dashboard/shell';
import { AuthProvider } from '@/hooks/use-auth';

export const metadata: Metadata = { title: { default: 'Dashboard', template: '%s | Mella' }, robots: { index: false, follow: false } };

export default function DashboardLayout({ children }: { children: ReactNode }) {
  return (
    <AuthProvider>
      <DashboardShell>{children}</DashboardShell>
    </AuthProvider>
  );
}
