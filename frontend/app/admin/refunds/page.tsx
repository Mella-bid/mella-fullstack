import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { RefundQueue } from '@/components/admin/finance';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('admin.meta');
  return { title: t('refunds') };
}

export default function RefundQueuePage() {
  return <RefundQueue />;
}
