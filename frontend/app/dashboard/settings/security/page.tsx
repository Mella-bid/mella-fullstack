import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { SecuritySettings } from '@/components/dashboard/security-settings';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('dash.meta');
  return { title: t('security') };
}

export default function SecuritySettingsPage() {
  return <SecuritySettings />;
}
