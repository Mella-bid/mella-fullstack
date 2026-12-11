import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { AccountPage } from '@/components/dashboard/account-page';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('dash.account');
  return { title: t('title') };
}

export default function DashboardAccountPage() {
  return <AccountPage />;
}
