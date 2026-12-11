'use client';

import { CircleCheck, Info, OctagonAlert, TriangleAlert, X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useState } from 'react';
import {
  ANNOUNCEMENTS_CHANGED, CHANGED_STORAGE_KEY, DISMISSED_STORAGE_KEY, fetchActiveAnnouncements, readDismissed, writeDismissed,
  type ActiveAnnouncement, type AnnouncementType,
} from '@/lib/announcements';
import { cn } from '@/lib/utils';

/** How often an open page checks for new or removed announcements. */
const POLL_MS = 30_000;

const STYLE: Record<AnnouncementType, { bar: string; icon: typeof Info; button: string }> = {
  EMERGENCY: { bar: 'bg-coral-700 text-white', icon: OctagonAlert, button: 'hover:bg-white/15 focus-visible:outline-white' },
  WARNING: { bar: 'bg-marigold-400 text-indigo-deep', icon: TriangleAlert, button: 'hover:bg-indigo-deep/10' },
  INFO: { bar: 'bg-blue-700 text-white', icon: Info, button: 'hover:bg-white/15 focus-visible:outline-white' },
  SUCCESS: { bar: 'bg-leaf-700 text-white', icon: CircleCheck, button: 'hover:bg-white/15 focus-visible:outline-white' },
};

/** One notice. Also used by the admin workspace as a live preview. */
export function AnnouncementBar({ type, message, onDismiss, className }: { type: AnnouncementType; message: string; onDismiss?: () => void; className?: string }) {
  const t = useTranslations('common.announcement');
  const s = STYLE[type];
  const Icon = s.icon;
  return (
    <div role={type === 'EMERGENCY' ? 'alert' : 'status'} className={cn('animate-rise', s.bar, className)}>
      <div className="mx-auto flex max-w-7xl items-start gap-3 px-4 py-2.5 sm:items-center sm:px-8">
        <Icon className="mt-0.5 size-[1.15rem] shrink-0 sm:mt-0" aria-hidden />
        <p className="min-w-0 flex-1 text-sm leading-snug sm:text-[0.93rem]">
          <span className="font-bold">{t(`types.${type}`)}:</span> <span className="break-words">{message}</span>
        </p>
        {onDismiss && (
          <button type="button" onClick={onDismiss} aria-label={t('dismiss')}
            className={cn('-my-1.5 -mr-2 grid size-9 shrink-0 place-items-center rounded-lg transition-colors', s.button)}>
            <X className="size-[1.1rem]" aria-hidden />
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * Site-wide announcements from the admin workspace, above the page header. Checks for changes every
 * 30 seconds, whenever the tab comes back into view, and at once when staff change one in this browser.
 * A dismissal is remembered on this device until the announcement's wording changes.
 */
export function AnnouncementBanner() {
  const t = useTranslations('common.announcement');
  const locale = useLocale();
  const [items, setItems] = useState<ActiveAnnouncement[]>([]);
  const [dismissed, setDismissed] = useState<Record<string, string>>({});
  const [now, setNow] = useState(() => Date.now());

  const load = useCallback(async () => {
    try { setItems(await fetchActiveAnnouncements()); setNow(Date.now()); } catch { /* keep what is showing; try again later */ }
  }, []);

  useEffect(() => {
    setDismissed(readDismissed());
    void load();
    const timer = setInterval(() => { if (document.visibilityState === 'visible') void load(); }, POLL_MS);
    const onVisible = () => { if (document.visibilityState === 'visible') void load(); };
    // Another tab dismissed one, or staff changed one in another tab: follow it here too.
    const onStorage = (e: StorageEvent) => {
      if (e.key === DISMISSED_STORAGE_KEY) setDismissed(readDismissed());
      if (e.key === CHANGED_STORAGE_KEY) void load();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener(ANNOUNCEMENTS_CHANGED, load);
    window.addEventListener('storage', onStorage);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener(ANNOUNCEMENTS_CHANGED, load);
      window.removeEventListener('storage', onStorage);
    };
  }, [load]);

  // Hide a notice the moment its end time passes, without waiting for the next check.
  useEffect(() => {
    const next = items.map((a) => (a.expiresAt ? new Date(a.expiresAt).getTime() : Infinity)).filter((t) => t > now).sort((a, b) => a - b)[0];
    if (next === undefined || next === Infinity) return;
    const id = setTimeout(() => setNow(Date.now()), Math.min(next - Date.now() + 50, 2 ** 31 - 1));
    return () => clearTimeout(id);
  }, [items, now]);

  const visible = items.filter((a) => dismissed[a.id] !== a.version && (!a.expiresAt || new Date(a.expiresAt).getTime() > now));
  if (!visible.length) return null;

  const dismiss = (a: ActiveAnnouncement) => setDismissed((d) => writeDismissed({ ...d, [a.id]: a.version }, items.map((x) => x.id)));
  return (
    <div className="relative z-[60] divide-y divide-black/10" aria-label={t('label')}>
      {visible.map((a) => (
        <AnnouncementBar key={a.id} type={a.type} message={locale === 'am' && a.messageAm ? a.messageAm : a.message} onDismiss={() => dismiss(a)} />
      ))}
    </div>
  );
}
