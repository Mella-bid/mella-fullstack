'use client';

import { Smartphone } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { shouldOfferHomeScreen, type TelegramWebApp } from '@/lib/telegram';
import { haptic, onTelegramReady } from '@/lib/telegram-runtime';
import { cn } from '@/lib/utils';

/**
 * "Add Mella to your home screen": a shortcut that opens the Mini App like an ordinary app.
 * Shown only inside Telegram, only where Telegram supports it (Bot API 8.0+), and only until it is added.
 */
export function AddToHomeScreen({ className }: { className?: string }) {
  const t = useTranslations('telegram');
  const [tg, setTg] = useState<TelegramWebApp | null>(null);

  useEffect(() => {
    let hide: (() => void) | undefined;
    const stop = onTelegramReady((webApp) => {
      if (!webApp.isVersionAtLeast?.('8.0') || !webApp.checkHomeScreenStatus || !webApp.addToHomeScreen) return;
      webApp.checkHomeScreenStatus((status) => { if (shouldOfferHomeScreen(status)) setTg(webApp); });
      hide = () => setTg(null);
      webApp.onEvent?.('homeScreenAdded', hide);
    });
    return () => { stop(); if (hide) window.Telegram?.WebApp?.offEvent?.('homeScreenAdded', hide); };
  }, []);

  if (!tg) return null;
  return (
    <button
      type="button"
      onClick={() => { haptic.tap(); tg.addToHomeScreen?.(); }}
      className={cn('flex w-full items-center gap-3 rounded-xl border border-blue-100 bg-blue-50 px-3.5 py-2.5 text-left text-sm font-semibold text-blue-800 hover:bg-blue-100', className)}
    >
      <Smartphone className="size-5 shrink-0" aria-hidden />
      {t('addToHome')}
    </button>
  );
}
