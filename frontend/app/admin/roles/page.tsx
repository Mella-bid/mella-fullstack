import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { RolesView } from '@/components/admin/governance';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('admin.meta');
  return { title: t('roles') };
}

export default function RolesViewPage() {
  return <RolesView />;
}
