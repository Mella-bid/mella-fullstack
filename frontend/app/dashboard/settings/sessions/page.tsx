import type { Metadata } from 'next';
import { SessionsSettings } from '@/components/dashboard/sessions-settings';

export const metadata: Metadata = { title: 'Signed-in devices' };

export default function SessionsSettingsPage() {
  return <SessionsSettings />;
}
