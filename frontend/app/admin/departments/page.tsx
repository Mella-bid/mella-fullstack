import type { Metadata } from 'next';
import { DepartmentList } from '@/components/admin/governance';

export const metadata: Metadata = { title: 'Departments' };

export default function DepartmentListPage() {
  return <DepartmentList />;
}
