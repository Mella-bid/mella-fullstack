import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { DisputesView } from '@/components/admin/operations';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('admin.meta');
  return { title: t('disputes') };
}

export default function DisputesViewPage() {
  return <DisputesView />;
}
