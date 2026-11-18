import type { Metadata } from 'next';
import { PublicAuctionDetail } from '@/components/auctions/public-auction-detail';

export const metadata: Metadata = { title: 'Auction' };

export default async function AuctionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PublicAuctionDetail id={id} />;
}
