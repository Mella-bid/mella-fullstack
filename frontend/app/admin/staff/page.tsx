import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { StaffList } from '@/components/admin/governance';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('admin.meta');
  return { title: t('staff') };
}

export default function StaffListPage() {
  return <StaffList />;
}
