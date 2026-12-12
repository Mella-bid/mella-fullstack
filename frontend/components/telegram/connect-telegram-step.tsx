'use client';

import { BellRing, Clock, Send, Zap } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { buttonStyles } from '@/components/ui/button';
import { Card } from '@/components/ui/primitives';
import { useAuth } from '@/hooks/use-auth';
import { safeNext } from '@/lib/utils';
import { ConnectTelegram } from './connect-telegram';

export const CONNECT_TELEGRAM_PATH = '/dashboard/connect-telegram';

/** Where a new browser sign-up goes first, keeping where they were heading. */
export const connectTelegramStep = (next: string) =>
  `${CONNECT_TELEGRAM_PATH}?next=${encodeURIComponent(safeNext(next))}`;

/** The step right after signing up in a browser: connect Telegram now, or later. */
export function ConnectTelegramStep() {
  const t = useTranslations('telegram.connect');
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get('next'));
  const { user, setUser } = useAuth();
  const [linked, setLinked] = useState(false);
  const leave = useCallback(() => router.replace(next), [router, next]);

  // Nothing to offer to staff, or to someone already connected.
  const skip = !!user && (user.isStaff || (user.telegramLinked && !linked));
  useEffect(() => { if (skip) leave(); }, [skip, leave]);
  if (!user || skip) return null;

  const benefits = [
    { icon: BellRing, text: t('benefit1') },
    { icon: Clock, text: t('benefit2') },
    { icon: Zap, text: t('benefit3') },
  ];

  return (
    <Card className="mx-auto max-w-lg p-5 sm:p-8">
      <span className="grid size-12 place-items-center rounded-full bg-[#229ED9] text-white"><Send className="size-6" aria-hidden /></span>
      <h1 className="mt-4 text-2xl font-bold text-night">{t('stepTitle')}</h1>
      <p className="mt-2 text-ink-soft">{t('stepBody')}</p>
      <ul className="mt-4 space-y-2">
        {benefits.map(({ icon: Icon, text }) => (
          <li key={text} className="flex items-center gap-3 text-sm"><Icon className="size-4 shrink-0 text-[#229ED9]" aria-hidden />{text}</li>
        ))}
      </ul>
      <div className="mt-6">
        <ConnectTelegram autoStart onLinked={(u) => { setUser(u); setLinked(true); }} onUnavailable={leave} />
      </div>
      <div className="mt-6 border-t border-line pt-4">
        {linked
          ? <button type="button" onClick={leave} className={buttonStyles('primary', 'lg', 'w-full')}>{t('continue')}</button>
          : <button type="button" onClick={leave} className={buttonStyles('ghost', 'md', 'w-full')}>{t('later')}</button>}
      </div>
    </Card>
  );
}
