import type { Metadata } from 'next';
import { DepartmentDetail } from '@/components/admin/governance';

export const metadata: Metadata = { title: 'Department' };

export default async function DepartmentDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <DepartmentDetail id={id} />;
}
