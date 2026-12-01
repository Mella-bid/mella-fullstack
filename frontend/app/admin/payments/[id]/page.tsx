import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { PaymentDetail } from '@/components/admin/finance';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('admin.meta');
  return { title: t('payment') };
}

export default async function PaymentDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PaymentDetail id={id} />;
}
