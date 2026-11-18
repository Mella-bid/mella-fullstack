import type { Metadata } from 'next';
import { MyPayments } from '@/components/dashboard/customer-money';

export const metadata: Metadata = { title: 'Payments' };

export default function PaymentsPage() {
  return <MyPayments />;
}
