import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { RegistrationQueue } from '@/components/admin/finance';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('admin.meta');
  return { title: t('registrations') };
}

export default function RegistrationQueuePage() {
  return <RegistrationQueue />;
}
