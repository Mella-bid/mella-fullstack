import type { Metadata } from 'next';
import { RefundDetail } from '@/components/admin/finance';

export const metadata: Metadata = { title: 'Refund' };

export default async function RefundDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <RefundDetail id={id} />;
}
