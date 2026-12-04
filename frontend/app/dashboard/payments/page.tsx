import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { MyPayments } from '@/components/dashboard/customer-money';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('dash.meta');
  return { title: t('payments') };
}

export default function PaymentsPage() {
  return <MyPayments />;
}
