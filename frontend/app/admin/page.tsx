import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { AdminOverview } from '@/components/admin/overview';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('admin.meta');
  return { title: t('overview') };
}

export default function AdminOverviewPage() {
  return <AdminOverview />;
}
