import type { Metadata } from 'next';
import { MyAuctions } from '@/components/dashboard/customer-money';

export const metadata: Metadata = { title: 'Auctions' };

export default function MyAuctionsPage() {
  return <MyAuctions />;
}
