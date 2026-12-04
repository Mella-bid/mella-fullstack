'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useMemo } from 'react';

/**
 * Dates, times and "3 hours ago" in the reader's language.
 */
const FORMAT_LOCALE: Record<string, string> = { en: 'en-GB', am: 'am-ET' };
const TZ = 'Africa/Addis_Ababa';

export function useDateFormat() {
  const locale = useLocale();
  const t = useTranslations('auctions.relative');
  return useMemo(() => {
    const tag = FORMAT_LOCALE[locale] ?? 'en-GB';
    // Amharic short month names are cut oddly ("ዲሴም"), so it uses full ones.
    const dateOpts: Intl.DateTimeFormatOptions = { day: 'numeric', month: locale === 'am' ? 'long' : 'short', year: 'numeric' };
    const dateF = new Intl.DateTimeFormat(tag, { ...dateOpts, timeZone: TZ });
    const dateTimeF = new Intl.DateTimeFormat(tag, { ...dateOpts, hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: TZ });
    const timeF = new Intl.DateTimeFormat(tag, { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23', timeZone: TZ });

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

    return {
      date: (iso: string) => dateF.format(new Date(iso)),
      dateTime: (iso: string) => dateTimeF.format(new Date(iso)),
      time: (iso: string) => timeF.format(new Date(iso)),
      relative,
      /** Past events: relative for the last month, then the date. */
      timeAgo: (iso: string) => (Date.now() - new Date(iso).getTime() < 30 * 86_400_000 ? relative(iso) : dateF.format(new Date(iso))),
    };
  }, [locale, t]);
}
