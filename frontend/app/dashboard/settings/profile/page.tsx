import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { ProfileSettings } from '@/components/dashboard/profile-settings';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('dash.meta');
  return { title: t('profile') };
}

export default function ProfileSettingsPage() {
  return <ProfileSettings />;
}
