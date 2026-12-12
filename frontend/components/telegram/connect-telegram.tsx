'use client';

import { Check, Send, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Button, buttonStyles } from '@/components/ui/button';
import { FormAlert, Spinner } from '@/components/ui/primitives';
import { ApiError } from '@/lib/api';
import { errorMessage } from '@/lib/forms';
import { botStartLink } from '@/lib/telegram';
import { profileService, type TelegramConnect } from '@/services/profile';
import type { User } from '@/types';

const POLL_MS = 2500;
const TELEGRAM_BLUE = '!bg-[#229ED9] hover:!bg-[#1c8cc2]';

/**
 * "Connect Telegram" from the website, made for phones:
 *  1. We create a one-time link and show "Open Telegram" (a real link, so phones open the Telegram app).
 *  2. They tap Start in the Mella bot. Meanwhile this page checks every few seconds, and again the moment
 *     they come back to the browser.
 *  3. We show which Telegram account pressed Start and they confirm it is theirs. Only then is it linked.
 */
export function ConnectTelegram({ autoStart = false, onLinked, onUnavailable }: {
  autoStart?: boolean;
  onLinked: (user: User) => void;
  /** Telegram is not set up on the server: the caller can hide the offer. */
  onUnavailable?: () => void;
}) {
  const t = useTranslations('telegram.connect');
  const [req, setReq] = useState<TelegramConnect | null>(null);
  const [startParam, setStartParam] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);

  const create = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await profileService.startTelegramConnect();
      setReq(r);
      setStartParam(r.startParam ?? null);
    } catch (e) {
      if (e instanceof ApiError && e.code === 'TELEGRAM_NOT_CONFIGURED') onUnavailable?.();
      setError(errorMessage(e));
    } finally { setBusy(false); }
  }, [onUnavailable]);

  useEffect(() => {
    if (autoStart && !started.current) { started.current = true; void create(); }
  }, [autoStart, create]);

  const id = req?.id;
  const waiting = req?.status === 'waiting';
  const check = useCallback(async () => {
    if (!id) return;
    try { setReq(await profileService.telegramConnectStatus(id)); } catch { /* a missed check is retried on the next tick */ }
  }, [id]);

  // Watch for Start while waiting: on a timer, and at once when they switch back from Telegram.
  useEffect(() => {
    if (!waiting) return;
    const timer = window.setInterval(check, POLL_MS);
    const onBack = () => { if (document.visibilityState === 'visible') void check(); };
    document.addEventListener('visibilitychange', onBack);
    window.addEventListener('focus', onBack);
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', onBack); window.removeEventListener('focus', onBack); };
  }, [waiting, check]);

  async function act(fn: (id: string) => Promise<TelegramConnect>) {
    if (!id) return;
    setBusy(true);
    setError(null);
    try {
      const r = await fn(id);
      setReq(r);
      if (r.status === 'linked' && r.user) onLinked(r.user);
    } catch (e) { setError(errorMessage(e)); void check(); } finally { setBusy(false); }
  }

  const alert = error && <FormAlert>{error}</FormAlert>;

  if (!req || !startParam) {
    return (
      <div className="space-y-3">
        {alert}
        <Button type="button" size="lg" loading={busy} onClick={create} className={`w-full sm:w-auto ${TELEGRAM_BLUE}`}>
          <Send className="size-4" aria-hidden />{t('button')}
        </Button>
      </div>
    );
  }

  if (req.status === 'linked') {
    return <p role="status" className="flex items-center gap-2 font-semibold text-emerald-700"><Check className="size-5" aria-hidden />{t('done')}</p>;
  }

  if (req.status === 'expired' || req.status === 'cancelled') {
    return (
      <div className="space-y-3">
        {alert}
        <p className="text-sm text-ink-soft">{t(req.status)}</p>
        <Button type="button" loading={busy} onClick={create} className={TELEGRAM_BLUE}><Send className="size-4" aria-hidden />{t('retry')}</Button>
      </div>
    );
  }

  if (req.status === 'started') {
    const who = req.telegram?.username ? `@${req.telegram.username}` : (req.telegram?.name ?? 'Telegram');
    if (req.problem === 'TELEGRAM_ALREADY_LINKED') {
      return (
        <div className="space-y-3">
          <FormAlert>{t('taken', { who })}</FormAlert>
          <Button type="button" loading={busy} onClick={create} className={TELEGRAM_BLUE}><Send className="size-4" aria-hidden />{t('retry')}</Button>
        </div>
      );
    }
    return (
      <div className="space-y-4 rounded-2xl border border-[#229ED9]/30 bg-[#229ED9]/[0.07] p-4" role="group" aria-label={t('isThisYou')}>
        {alert}
        <div>
          <p className="font-bold">{t('isThisYou')}</p>
          <p className="mt-1 flex items-center gap-2 text-lg font-semibold">
            <span className="grid size-8 place-items-center rounded-full bg-[#229ED9] text-white"><Send className="size-4" aria-hidden /></span>
            <span>{who}</span>
            {req.telegram?.username && req.telegram.name && <span className="text-sm font-normal text-ink-soft">({req.telegram.name})</span>}
          </p>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button type="button" size="lg" loading={busy} onClick={() => act(profileService.confirmTelegramConnect)} className={`w-full sm:w-auto ${TELEGRAM_BLUE}`}>
            <Check className="size-4" aria-hidden />{t('yes')}
          </Button>
          <Button type="button" size="lg" variant="ghost" disabled={busy} onClick={() => act(profileService.cancelTelegramConnect)} className="w-full sm:w-auto">
            <X className="size-4" aria-hidden />{t('no')}
          </Button>
        </div>
      </div>
    );
  }

  // Waiting for Start in the bot.
  return (
    <div className="space-y-4">
      {alert}
      <a href={botStartLink(startParam)} target="_blank" rel="noopener noreferrer" className={buttonStyles('primary', 'lg', `w-full sm:w-auto ${TELEGRAM_BLUE}`)}>
        <Send className="size-4" aria-hidden />{t('open')}
      </a>
      <ol className="list-decimal space-y-1 pl-5 text-sm text-ink-soft">
        <li>{t('step1')}</li>
        <li>{t('step2')}</li>
        <li>{t('step3')}</li>
      </ol>
      <p className="flex items-center gap-2 text-sm text-ink-muted"><Spinner className="size-4" label={t('waiting')} />{t('waiting')}</p>
    </div>
  );
}
