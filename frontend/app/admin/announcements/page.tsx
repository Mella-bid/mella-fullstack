import type { Metadata } from 'next';
import { AnnouncementsView } from '@/components/admin/announcements';

export const metadata: Metadata = { title: 'Announcements' };

export default function AnnouncementsPage() {
  return <AnnouncementsView />;
}
