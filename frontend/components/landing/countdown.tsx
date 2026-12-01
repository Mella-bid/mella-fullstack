'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';

function parts(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return { d: Math.floor(s / 86_400), h: Math.floor((s % 86_400) / 3600), m: Math.floor((s % 3600) / 60), s: s % 60 };
}

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * Live countdown to an ISO time. Ticks every second in the last day, every minute before that.
 * Server and client clocks differ by a moment, so the text is allowed to differ on hydration.
 */
export function Countdown({ to, className, endedLabel }: { to: string; className?: string; endedLabel?: string }) {
  const t = useTranslations('countdown');
  const target = new Date(to).getTime();
  const [now, setNow] = useState(() => Date.now());
  const left = target - now;

  useEffect(() => {
    if (left <= 0) return;
    const id = setInterval(() => setNow(Date.now()), left < 86_400_000 ? 1000 : 60_000);
    return () => clearInterval(id);
  }, [left]);

  const { d, h, m, s } = parts(left);
  const text = left <= 0 ? (endedLabel ?? t('ended')) : d > 0 ? t('days', { d, h: pad(h), m: pad(m) }) : `${pad(h)}:${pad(m)}:${pad(s)}`;
  return (
    <time dateTime={to} className={className} suppressHydrationWarning aria-live="off">
      {text}
    </time>
  );
}
