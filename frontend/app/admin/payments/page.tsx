import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Suspense } from 'react';
import { PaymentQueue } from '@/components/admin/finance';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('admin.meta');
  return { title: t('payments') };
}

export default function PaymentQueuePage() {
  return <Suspense><PaymentQueue /></Suspense>;
}
