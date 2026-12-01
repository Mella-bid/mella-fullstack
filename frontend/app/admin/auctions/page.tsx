import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { AdminAuctionList } from '@/components/admin/auctions';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('admin.meta');
  return { title: t('auctions') };
}

export default function AdminAuctionListPage() {
  return <AdminAuctionList />;
}
