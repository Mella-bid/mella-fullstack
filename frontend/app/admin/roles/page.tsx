import type { Metadata } from 'next';
import { RolesView } from '@/components/admin/governance';

export const metadata: Metadata = { title: 'Roles & permissions' };

export default function RolesViewPage() {
  return <RolesView />;
}
