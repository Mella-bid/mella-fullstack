import type { Metadata } from 'next';
import { RegistrationQueue } from '@/components/admin/finance';

export const metadata: Metadata = { title: 'Registrations' };

export default function RegistrationQueuePage() {
  return <RegistrationQueue />;
}
