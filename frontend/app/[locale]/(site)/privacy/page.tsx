import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { LegalPage } from '@/components/landing/legal';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('meta');
  return { title: t('privacyTitle') };
}

export default async function PrivacyPage() {
  const meta = await getTranslations('meta');
  return <LegalPage title={meta('privacyTitle')} ns="legal.privacy" updated={new Date('2026-12-10')} />;
}
