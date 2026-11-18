import type { Metadata } from 'next';
import { AdminAuctionDetail } from '@/components/admin/auctions';

export const metadata: Metadata = { title: 'Auction' };

export default async function AdminAuctionDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <AdminAuctionDetail id={id} />;
}
