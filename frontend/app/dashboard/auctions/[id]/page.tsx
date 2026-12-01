import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { AuctionRoom } from '@/components/auctions/auction-room';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('dash.meta');
  return { title: t('auction') };
}

export default async function AuctionRoomPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <AuctionRoom id={id} />;
}
