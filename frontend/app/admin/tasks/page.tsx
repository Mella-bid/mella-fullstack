import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { TaskBoard } from '@/components/admin/operations';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('admin.meta');
  return { title: t('tasks') };
}

export default function TaskBoardPage() {
  return <TaskBoard />;
}
