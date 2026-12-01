import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { RefundDetail } from '@/components/admin/finance';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('admin.meta');
  return { title: t('refund') };
}

export default async function RefundDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <RefundDetail id={id} />;
}
