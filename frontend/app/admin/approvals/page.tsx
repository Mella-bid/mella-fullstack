import type { Metadata } from 'next';
import { ApprovalsInbox } from '@/components/admin/operations';

export const metadata: Metadata = { title: 'Approvals' };

export default function ApprovalsInboxPage() {
  return <ApprovalsInbox />;
}
