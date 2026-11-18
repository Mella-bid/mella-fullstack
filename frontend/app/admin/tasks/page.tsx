import type { Metadata } from 'next';
import { TaskBoard } from '@/components/admin/operations';

export const metadata: Metadata = { title: 'Tasks' };

export default function TaskBoardPage() {
  return <TaskBoard />;
}
