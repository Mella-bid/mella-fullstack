import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { CustomerDetail } from '@/components/admin/operations';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('admin.meta');
  return { title: t('customer') };
}

export default async function CustomerDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <CustomerDetail id={id} />;
}
