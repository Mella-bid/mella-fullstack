import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { ApprovalsInbox } from '@/components/admin/operations';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('admin.meta');
  return { title: t('approvals') };
}

export default function ApprovalsInboxPage() {
  return <ApprovalsInbox />;
}
