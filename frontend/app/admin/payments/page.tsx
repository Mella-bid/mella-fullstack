import type { Metadata } from 'next';
import { Suspense } from 'react';
import { PaymentQueue } from '@/components/admin/finance';

export const metadata: Metadata = { title: 'Payments' };

export default function PaymentQueuePage() {
  return <Suspense><PaymentQueue /></Suspense>;
}
