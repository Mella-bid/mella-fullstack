import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { SessionsSettings } from '@/components/dashboard/sessions-settings';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('dash.meta');
  return { title: t('sessions') };
}

export default function SessionsSettingsPage() {
  return <SessionsSettings />;
}
