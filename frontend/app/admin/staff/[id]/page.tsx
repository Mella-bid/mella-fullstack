import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { StaffDetail } from '@/components/admin/governance';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('admin.meta');
  return { title: t('staffMember') };
}

export default async function StaffDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <StaffDetail id={id} />;
}
