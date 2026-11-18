import type { Metadata } from 'next';
import { AdminAuctionList } from '@/components/admin/auctions';

export const metadata: Metadata = { title: 'Auctions' };

export default function AdminAuctionListPage() {
  return <AdminAuctionList />;
}
