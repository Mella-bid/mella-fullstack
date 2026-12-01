import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { MyAuctions } from '@/components/dashboard/customer-money';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('dash.meta');
  return { title: t('auctions') };
}

export default function MyAuctionsPage() {
  return <MyAuctions />;
}
