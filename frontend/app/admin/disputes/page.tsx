import type { Metadata } from 'next';
import { DisputesView } from '@/components/admin/operations';

export const metadata: Metadata = { title: 'Disputes' };

export default function DisputesViewPage() {
  return <DisputesView />;
}
