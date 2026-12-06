/**
 * Time zones and the Ethiopian clock.
 *
 * Staff schedule auctions in Addis Ababa time, whatever their device is set to. Ethiopia has no
 * daylight saving, so Addis Ababa is always UTC+3 and the conversion is plain arithmetic.
 * Customers see times in their own device's zone (see useDateFormat).
 */

export const ADDIS_TZ = 'Africa/Addis_Ababa';
const ADDIS_OFFSET_MS = 3 * 3_600_000;
const pad = (n: number) => String(n).padStart(2, '0');

/** "2026-12-13T15:00" in Addis Ababa time, for the schedule fields. Empty for no time. */
export function toAddisInput(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(new Date(iso).getTime() + ADDIS_OFFSET_MS);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

/** The instant an Addis Ababa "2026-12-13T15:00" stands for, as an ISO string. */
export function fromAddisInput(v: string): string | undefined {
  if (!v) return undefined;
  const d = new Date(`${v.length === 16 ? `${v}:00` : v}+03:00`);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
}

/** Hours and minutes on the clock in Addis Ababa at an instant. */
function addisHM(iso: string) {
  const d = new Date(new Date(iso).getTime() + ADDIS_OFFSET_MS);
  return { h: d.getUTCHours(), m: d.getUTCMinutes() };
}

export type EthiopianPeriod = 'morning' | 'day' | 'evening' | 'night';
const PERIOD_AM: Record<EthiopianPeriod, string> = { morning: 'ከጠዋቱ', day: 'ከቀኑ', evening: 'ከምሽቱ', night: 'ከሌሊቱ' };

/**
 * The Ethiopian (local) clock, where the day's hours are counted from sunrise: 7:00 AM is
 * "1 in the morning", 3:00 PM is "9 in the day", 8:00 PM is "2 in the evening".
 * Always read from Addis Ababa time, because that is the clock people in Ethiopia use.
 */
export function ethiopianClock(iso: string): { hour: number; minute: number; period: EthiopianPeriod } {
  const { h, m } = addisHM(iso);
  const hour = (h + 6) % 12 || 12;
  const period: EthiopianPeriod = h >= 6 && h < 12 ? 'morning' : h >= 12 && h < 18 ? 'day' : h >= 18 ? 'evening' : 'night';
  return { hour, minute: m, period };
}

/** "ከቀኑ" (in the day) and the like. */
export const ethiopianPeriodText = (p: EthiopianPeriod) => PERIOD_AM[p];

/** "ከቀኑ 9:00" for 3:00 PM in Addis Ababa. */
export function ethiopianClockText(iso: string): string {
  const { hour, minute, period } = ethiopianClock(iso);
  return `${PERIOD_AM[period]} ${hour}:${pad(minute)}`;
}

/** Staff-facing: "Sat 13 Dec 2026, 3:00 PM", in Addis Ababa time. */
export function formatAddis(iso: string, withWeekday = true): string {
  return new Intl.DateTimeFormat('en-GB', {
    ...(withWeekday ? { weekday: 'short' as const } : {}), day: 'numeric', month: 'short', year: 'numeric',
    hour: 'numeric', minute: '2-digit', hour12: true, timeZone: ADDIS_TZ,
  }).format(new Date(iso)).replace(/\b(am|pm)\b/, (s) => s.toUpperCase());
}

/** "in 2 days 4 hours" / "3 hours ago": precise enough for staff to check what they typed. */
export function spanFromNow(iso: string, now = Date.now()): string {
  const diff = new Date(iso).getTime() - now;
  let mins = Math.round(Math.abs(diff) / 60_000);
  if (mins < 1) return diff >= 0 ? 'in under a minute' : 'just now';
  const d = Math.floor(mins / 1440); mins -= d * 1440;
  const h = Math.floor(mins / 60); const m = mins - h * 60;
  const unit = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
  const parts = d ? [unit(d, 'day'), h ? unit(h, 'hour') : ''] : h ? [unit(h, 'hour'), m ? unit(m, 'minute') : ''] : [unit(m, 'minute')];
  const text = parts.filter(Boolean).join(' ');
  return diff >= 0 ? `in ${text}` : `${text} ago`;
}
