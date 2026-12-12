import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Suspense } from 'react';
import { ConnectTelegramStep } from '@/components/telegram/connect-telegram-step';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('telegram.connect');
  return { title: t('stepTitle') };
}

export default function ConnectTelegramPage() {
  return <Suspense><ConnectTelegramStep /></Suspense>;
}
