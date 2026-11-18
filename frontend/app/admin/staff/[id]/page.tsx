import type { Metadata } from 'next';
import { StaffDetail } from '@/components/admin/governance';

export const metadata: Metadata = { title: 'Staff member' };

export default async function StaffDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <StaffDetail id={id} />;
}
