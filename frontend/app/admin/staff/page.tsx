import type { Metadata } from 'next';
import { StaffList } from '@/components/admin/governance';

export const metadata: Metadata = { title: 'Staff' };

export default function StaffListPage() {
  return <StaffList />;
}
