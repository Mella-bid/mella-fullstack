import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Overview } from '@/components/dashboard/overview';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('dash.meta');
  return { title: t('overview') };
}

export default function DashboardPage() {
  return <Overview />;
}
