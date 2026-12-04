import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { PublicAuctionDetail } from '@/components/auctions/public-auction-detail';

type Props = { params: Promise<{ locale: string; id: string }> };

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('meta');
  return { title: t('auctionTitle') };
}

export default async function AuctionPage({ params }: Props) {
  const { id } = await params;
  return <PublicAuctionDetail id={id} />;
}
