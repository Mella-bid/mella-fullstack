import { api } from '@/lib/api';

export type AnnouncementType = 'EMERGENCY' | 'WARNING' | 'INFO' | 'SUCCESS';
export const ANNOUNCEMENT_TYPES: AnnouncementType[] = ['EMERGENCY', 'WARNING', 'INFO', 'SUCCESS'];

/** What every visitor receives: published, not expired, most severe first. */
export interface ActiveAnnouncement {
  id: string;
  type: AnnouncementType;
  message: string;
  messageAm: string | null;
  expiresAt: string | null;
  /** Changes whenever the announcement is edited, so a new wording shows again after a dismissal. */
  version: string;
}

export interface AdminAnnouncement {
  id: string;
  type: AnnouncementType;
  message: string;
  messageAm: string | null;
  isPublished: boolean;
  publishedAt: string | null;
  expiresAt: string | null;
  status: 'DRAFT' | 'LIVE' | 'EXPIRED';
  createdAt: string;
  updatedAt: string;
  createdBy: string | null;
  updatedBy: string | null;
}

export const fetchActiveAnnouncements = () => api<ActiveAnnouncement[]>('/announcements');

/** Fired after staff change an announcement, so open banners refresh at once instead of at the next poll. */
export const ANNOUNCEMENTS_CHANGED = 'mella:announcements-changed';
/** Storage key touched on every change, so other tabs of this browser (the public site next to the admin) refresh too. */
export const CHANGED_STORAGE_KEY = 'mella.announcementsChangedAt';
export function announceChange() {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new Event(ANNOUNCEMENTS_CHANGED));
  try { window.localStorage.setItem(CHANGED_STORAGE_KEY, String(Date.now())); } catch { /* storage unavailable */ }
}

const STORAGE_KEY = 'mella.dismissedAnnouncements';

/** Dismissed announcements on this device: id → the version that was dismissed. */
export function readDismissed(): Record<string, string> {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

/** Saves a dismissal and forgets ones for announcements that are no longer shown, so storage stays small. */
export function writeDismissed(map: Record<string, string>, keep: string[]) {
  const pruned = Object.fromEntries(Object.entries(map).filter(([id]) => keep.includes(id)));
  try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(pruned)); } catch { /* private mode: dismissal lasts for this page only */ }
  return pruned;
}

export const DISMISSED_STORAGE_KEY = STORAGE_KEY;
