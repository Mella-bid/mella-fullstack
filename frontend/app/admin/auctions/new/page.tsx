import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { NewAuction } from '@/components/admin/auctions';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('admin.meta');
  return { title: t('newAuction') };
}

export default function NewAuctionPage() {
  return <NewAuction />;
}
