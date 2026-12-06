'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useMemo, useSyncExternalStore } from 'react';
import { ADDIS_TZ, ethiopianClock, ethiopianPeriodText } from '@/lib/time';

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
    const timeF = new Intl.DateTimeFormat(tag, { ...clock, second: '2-digit', timeZone: tz });
    const dayF = new Intl.DateTimeFormat(tag, { weekday: 'short', day: 'numeric', month: am ? 'long' : 'short', timeZone: tz });
    const dayYearF = new Intl.DateTimeFormat(tag, { weekday: 'short', day: 'numeric', month: am ? 'long' : 'short', year: 'numeric', timeZone: tz });
    const hourF = new Intl.DateTimeFormat(tag, { hour: 'numeric', hour12: true, timeZone: tz });
    const hourMinF = new Intl.DateTimeFormat(tag, { ...clock, timeZone: tz });
    const ymd = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: tz });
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
     * A short date and time in the reader's own zone: "Today, 3 PM", "Tomorrow, 9:30 AM",
     * "Wed 2 Dec, 3 PM" (the year only when it is not this year). No zone name: it is their own clock.
     * Amharic readers in Ethiopia also get the local clock, "(ከቀኑ 9)".
     */
    const dateTime = (iso: string) => {
      const d = new Date(iso);
      const key = ymd.format(d);
      const today = ymd.format(new Date());
      const shift = (days: number) => ymd.format(new Date(Date.now() + days * 86_400_000));
      const day = key === today ? t('today') : key === shift(1) ? t('tomorrow') : key === shift(-1) ? t('yesterday')
        : (key.slice(0, 4) === today.slice(0, 4) ? dayF : dayYearF).format(d);
      // Whole hours read "3 PM"; minutes are checked in the reader's zone (some zones are off by half an hour).
      const whole = hourMinF.formatToParts(d).find((p) => p.type === 'minute')?.value === '00';
      const time = upper((whole ? hourF : hourMinF).format(d));
      const text = t('dayTime', { day, time });
      if (!am || away) return text;
      const e = ethiopianClock(iso);
      return `${text} (${ethiopianPeriodText(e.period)} ${e.hour}${e.minute ? `:${String(e.minute).padStart(2, '0')}` : ''})`;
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
