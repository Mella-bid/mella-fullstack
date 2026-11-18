import type { Metadata } from 'next';
import { RefundQueue } from '@/components/admin/finance';

export const metadata: Metadata = { title: 'Refunds' };

export default function RefundQueuePage() {
  return <RefundQueue />;
}
