import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { CustomerList } from '@/components/admin/operations';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('admin.meta');
  return { title: t('customers') };
}

export default function CustomerListPage() {
  return <CustomerList />;
}
