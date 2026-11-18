import type { Metadata } from 'next';
import { NewAuction } from '@/components/admin/auctions';

export const metadata: Metadata = { title: 'New auction' };

export default function NewAuctionPage() {
  return <NewAuction />;
}
