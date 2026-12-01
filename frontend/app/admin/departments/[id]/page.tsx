import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { DepartmentDetail } from '@/components/admin/governance';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('admin.meta');
  return { title: t('department') };
}

export default async function DepartmentDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <DepartmentDetail id={id} />;
}
