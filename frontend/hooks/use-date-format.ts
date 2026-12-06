'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useMemo, useSyncExternalStore } from 'react';
import { ADDIS_TZ, ethiopianClockText } from '@/lib/time';

/**
 * Dates, times and "3 hours ago" in the reader's language and in the reader's own time zone.
 * The server does not know that zone, so the first render uses Addis Ababa time (where most
 * customers are) and switches to the device's zone right after hydration.
 */
const FORMAT_LOCALE: Record<string, string> = { en: 'en-GB', am: 'am-ET' };

const noop = () => () => {};
/** The device's zone; Addis Ababa when it keeps the same clock (UTC+3, e.g. Nairobi). */
function deviceZone() {
  if (new Date().getTimezoneOffset() === -180) return ADDIS_TZ;
  return Intl.DateTimeFormat().resolvedOptions().timeZone || ADDIS_TZ;
}

export function useTimeZone() {
  return useSyncExternalStore(noop, deviceZone, () => ADDIS_TZ);
}

export function useDateFormat() {
  const locale = useLocale();
  const t = useTranslations('auctions.relative');
  const tz = useTimeZone();
  return useMemo(() => {
    const tag = FORMAT_LOCALE[locale] ?? 'en-GB';
    const am = locale === 'am';
    const away = tz !== ADDIS_TZ;
    // Amharic short month names are cut oddly ("ዲሴም"), so it uses full ones.
    const dateOpts: Intl.DateTimeFormatOptions = { day: 'numeric', month: am ? 'long' : 'short', year: 'numeric', timeZone: tz };
    const clock: Intl.DateTimeFormatOptions = { hour: 'numeric', minute: '2-digit', hour12: true };
    const dateF = new Intl.DateTimeFormat(tag, dateOpts);
    const dateTimeF = new Intl.DateTimeFormat(tag, { weekday: 'short', ...dateOpts, ...clock, ...(away ? { timeZoneName: 'short' } : {}) });
    const timeF = new Intl.DateTimeFormat(tag, { ...clock, second: '2-digit', timeZone: tz });
    const upper = (s: string) => (am ? s : s.replace(/\b(am|pm)\b/, (x) => x.toUpperCase()));

    /** "in 3 hours" / "2 days ago". */
    const relative = (iso: string, now = Date.now()) => {
      const diff = new Date(iso).getTime() - now;
      const abs = Math.abs(diff);
      const units = [[86_400_000, 'Days'], [3_600_000, 'Hours'], [60_000, 'Minutes']] as const;
      for (const [ms, name] of units) {
        if (abs >= ms) return t(`${diff > 0 ? 'future' : 'past'}${name}`, { n: Math.round(abs / ms) });
      }
      return t(diff > 0 ? 'soon' : 'justNow');
    };

    /**
     * A date and time for people to plan around: "Sat 13 Dec 2026, 3:00 PM" in their own zone (with
     * the zone's name when it is not Addis Ababa time). Amharic readers also get the Ethiopian clock,
     * "(ከቀኑ 9:00)", which is always Addis Ababa time.
     */
    const dateTime = (iso: string) => {
      const main = upper(dateTimeF.format(new Date(iso)));
      if (!am) return main;
      return `${main} (${away ? 'አዲስ አበባ ' : ''}${ethiopianClockText(iso)})`;
    };

    return {
      date: (iso: string) => dateF.format(new Date(iso)),
      dateTime,
      time: (iso: string) => upper(timeF.format(new Date(iso))),
      relative,
      /** Past events: relative for the last month, then the date. */
      timeAgo: (iso: string) => (Date.now() - new Date(iso).getTime() < 30 * 86_400_000 ? relative(iso) : dateF.format(new Date(iso))),
    };
  }, [locale, t, tz]);
}
