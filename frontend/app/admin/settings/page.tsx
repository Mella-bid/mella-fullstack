import type { Metadata } from 'next';
import { SettingsView } from '@/components/admin/records';

export const metadata: Metadata = { title: 'Settings' };

export default function SettingsViewPage() {
  return <SettingsView />;
}
