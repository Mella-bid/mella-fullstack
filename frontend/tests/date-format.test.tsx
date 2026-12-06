import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

// The device zone: these readers are in Ethiopia.
process.env.TZ = 'Africa/Addis_Ababa';

// The shared test setup is English only; these tests switch language.
const lang = vi.hoisted(() => ({ current: 'en' as 'en' | 'am' }));
vi.mock('next-intl', async () => {
  const { createTranslator } = await import('use-intl/core');
  const messages = { en: (await import('@/messages/en.json')).default, am: (await import('@/messages/am.json')).default };
  return {
    useLocale: () => lang.current,
    useTranslations: (namespace?: string) => createTranslator({ locale: lang.current, messages: messages[lang.current], namespace: namespace as never, timeZone: 'Africa/Addis_Ababa' }),
  };
});

import { useDateFormat } from '@/hooks/use-date-format';

// 13 Dec 2026, 09:00 in Addis Ababa.
const NOW = new Date('2026-12-13T06:00:00.000Z');
const addis = (s: string) => new Date(`${s}+03:00`).toISOString();

describe('customer dates', () => {
  afterEach(() => { vi.useRealTimers(); lang.current = 'en'; });

  it('are short: today/tomorrow, no year this year, no ":00", no zone name', () => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
    const f = renderHook(() => useDateFormat()).result.current.dateTime;
    expect(f(addis('2026-12-13T15:00:00'))).toBe('Today, 3 PM');
    expect(f(addis('2026-12-14T09:30:00'))).toBe('Tomorrow, 9:30 AM');
    expect(f(addis('2026-12-02T15:00:00'))).toMatch(/^Wed,? 2 Dec, 3 PM$/);
    expect(f(addis('2027-01-08T15:00:00'))).toMatch(/2027, 3 PM$/);
  });

  it('adds the Ethiopian local clock for Amharic readers', () => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
    lang.current = 'am';
    const f = renderHook(() => useDateFormat()).result.current.dateTime;
    expect(f(addis('2026-12-14T15:00:00'))).toMatch(/^ነገ፣ .+ \(ከቀኑ 9\)$/);
    expect(f(addis('2026-12-14T15:30:00'))).toMatch(/\(ከቀኑ 9:30\)$/);
  });
});
