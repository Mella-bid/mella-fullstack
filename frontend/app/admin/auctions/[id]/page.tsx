import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { AdminAuctionDetail } from '@/components/admin/auctions';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('admin.meta');
  return { title: t('auction') };
}

export default async function AdminAuctionDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <AdminAuctionDetail id={id} />;
}
