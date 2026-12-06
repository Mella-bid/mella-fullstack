import { describe, expect, it } from 'vitest';
import { ethiopianClock, ethiopianClockText, formatAddis, fromAddisInput, spanFromNow, toAddisInput } from '@/lib/time';

describe('Addis Ababa time', () => {
  it('reads and writes schedule fields in Addis Ababa time, whatever the device zone', () => {
    // 3:00 PM in Addis Ababa is 12:00 UTC.
    expect(fromAddisInput('2026-12-13T15:00')).toBe('2026-12-13T12:00:00.000Z');
    expect(toAddisInput('2026-12-13T12:00:00.000Z')).toBe('2026-12-13T15:00');
    // Crossing midnight: 11:30 PM UTC is already the next day in Addis Ababa.
    expect(toAddisInput('2026-12-13T23:30:00.000Z')).toBe('2026-12-14T02:30');
    expect(toAddisInput(null)).toBe('');
    expect(fromAddisInput('')).toBeUndefined();
  });

  it('shows staff a plain date, AM/PM time and how far away it is', () => {
    expect(formatAddis('2026-12-13T12:00:00.000Z')).toMatch(/^Sun,? 13 Dec 2026, 3:00 PM$/);
    const now = Date.parse('2026-12-11T08:00:00.000Z');
    expect(spanFromNow('2026-12-13T12:00:00.000Z', now)).toBe('in 2 days 4 hours');
    expect(spanFromNow('2026-12-11T07:15:00.000Z', now)).toBe('45 minutes ago');
  });
});

describe('Ethiopian clock', () => {
  const at = (hhmm: string) => new Date(`2026-12-13T${hhmm}:00+03:00`).toISOString();
  it('counts hours from sunrise in Addis Ababa', () => {
    expect(ethiopianClockText(at('15:00'))).toBe('ከቀኑ 9:00');
    expect(ethiopianClockText(at('07:30'))).toBe('ከጠዋቱ 1:30');
    expect(ethiopianClockText(at('06:00'))).toBe('ከጠዋቱ 12:00');
    expect(ethiopianClockText(at('12:00'))).toBe('ከቀኑ 6:00');
    expect(ethiopianClockText(at('20:00'))).toBe('ከምሽቱ 2:00');
    expect(ethiopianClockText(at('02:00'))).toBe('ከሌሊቱ 8:00');
    expect(ethiopianClock(at('00:00'))).toEqual({ hour: 6, minute: 0, period: 'night' });
  });
});

describe('staff date helper', () => {
  it('writes AM/PM in capitals, in Addis Ababa time', async () => {
    const { formatDate } = await import('@/lib/utils');
    expect(formatDate('2026-12-13T12:00:00.000Z', true)).toBe('13 Dec 2026, 3:00 PM');
  });
});
