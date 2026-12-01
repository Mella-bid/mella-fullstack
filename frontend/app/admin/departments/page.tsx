import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { DepartmentList } from '@/components/admin/governance';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('admin.meta');
  return { title: t('departments') };
}

export default function DepartmentListPage() {
  return <DepartmentList />;
}
