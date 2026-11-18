import type { Metadata } from 'next';
import { MyRefunds } from '@/components/dashboard/customer-money';

export const metadata: Metadata = { title: 'Refunds' };

export default function RefundsPage() {
  return <MyRefunds />;
}
