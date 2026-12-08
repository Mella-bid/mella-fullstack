import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Suspense } from 'react';
import { ChapaReturn } from '@/components/dashboard/chapa-return';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('dash.meta');
  return { title: t('payments') };
}

/** Chapa sends the customer here after checkout (?tx_ref=…). */
export default function ChapaReturnPage() {
  return <Suspense><ChapaReturn /></Suspense>;
}
