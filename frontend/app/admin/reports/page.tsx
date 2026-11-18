import type { Metadata } from 'next';
import { ReportsView } from '@/components/admin/records';

export const metadata: Metadata = { title: 'Reports' };

export default function ReportsViewPage() {
  return <ReportsView />;
}
