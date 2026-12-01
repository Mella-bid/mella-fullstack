import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { ActivityView } from '@/components/dashboard/activity-view';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('dash.meta');
  return { title: t('activity') };
}

export default function ActivityPage() {
  return <ActivityView />;
}
