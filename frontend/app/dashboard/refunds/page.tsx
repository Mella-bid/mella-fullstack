import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { MyRefunds } from '@/components/dashboard/customer-money';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('dash.meta');
  return { title: t('refunds') };
}

export default function RefundsPage() {
  return <MyRefunds />;
}
