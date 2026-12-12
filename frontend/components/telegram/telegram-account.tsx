'use client';

import { Link2, Send, Unlink, UserPlus, X } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Button, buttonStyles } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/field';
import { Card, CardHeader, FormAlert } from '@/components/ui/primitives';
import { useAuth } from '@/hooks/use-auth';
import { useToast } from '@/hooks/use-toast';
import { syncAccountLanguage } from '@/lib/account-language';
import { ApiError } from '@/lib/api';
import { errorMessage } from '@/lib/forms';
import { TELEGRAM_BOT, type TelegramWebApp } from '@/lib/telegram';
import { ConnectTelegram } from './connect-telegram';
import { askToSendMessages, haptic, onTelegramReady } from '@/lib/telegram-runtime';
import { safeNext } from '@/lib/utils';
import { profileService } from '@/services/profile';
import { authService } from '@/services/auth';
import type { User } from '@/types';

/**
 * The Telegram Mini App session, if the site runs inside Telegram and Telegram gave us signed launch data.
 * The signed `initData` goes to the API, which checks it with the bot token; nothing here trusts it.
 */
export function useTelegramSession(): { tg: TelegramWebApp; initData: string; name: string; username: string | null; id: number | null } | null {
  const [tg, setTg] = useState<TelegramWebApp | null>(null);
  useEffect(() => onTelegramReady(setTg), []);
  if (!tg?.initData) return null;
  const u = tg.initDataUnsafe?.user;
  return { tg, initData: tg.initData, name: u?.first_name || u?.username || 'Telegram', username: u?.username ?? null, id: u?.id ?? null };
}

const code = (e: unknown) => (e instanceof ApiError ? e.code : undefined);

/** Login page, inside Telegram only: one tap for customers whose Telegram is already linked. */
export function ContinueWithTelegram() {
  const t = useTranslations('telegram');
  const locale = useLocale();
  const session = useTelegramSession();
  const { setUser } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [notLinked, setNotLinked] = useState(false);
  if (!session) return null;

  async function go() {
    setBusy(true);
    setMessage(null);
    try {
      const user = await authService.telegramSignIn(session!.initData);
      haptic.success();
      askToSendMessages();
      setUser(user);
      router.replace(syncAccountLanguage(user, locale, safeNext(params.get('next'))));
    } catch (e) {
      haptic.error();
      if (code(e) === 'TELEGRAM_NOT_LINKED') setNotLinked(true);
      else setMessage(errorMessage(e));
    } finally { setBusy(false); }
  }

  // No account for this Telegram yet: offer to create one (linked from the start) rather than a dead end.
  if (notLinked) {
    return (
      <div className="mb-6 space-y-4 rounded-2xl border border-[#229ED9]/30 bg-[#229ED9]/[0.07] p-4">
        <div>
          <p className="font-bold">{t('welcome', { name: session.name })}</p>
          <p className="mt-1 text-sm text-ink-soft">{t('noAccount')}</p>
        </div>
        <Link href="/register" className={buttonStyles('primary', 'lg', 'w-full !bg-[#229ED9] hover:!bg-[#1c8cc2]')}><UserPlus className="size-4" aria-hidden />{t('create')}</Link>
        <p className="text-sm text-ink-soft">{t.rich('haveAccount', { b: (c) => <strong>{c}</strong> })}</p>
      </div>
    );
  }

  return (
    <div className="mb-6 space-y-3">
      <Button type="button" size="lg" className="w-full !bg-[#229ED9] hover:!bg-[#1c8cc2]" onClick={go} loading={busy}>
        <Send className="size-4" aria-hidden />{t('continue', { name: session.name })}
      </Button>
      {message && <FormAlert>{message}</FormAlert>}
      <p className="flex items-center gap-3 text-xs font-semibold uppercase tracking-wider text-ink-muted"><span className="h-px flex-1 bg-line" />{t('or')}<span className="h-px flex-1 bg-line" /></p>
    </div>
  );
}

const DISMISS_KEY = (tgId: number | null) => `mella:telegram-link-dismissed:${tgId ?? 'unknown'}`;

/** Dashboard, inside Telegram only: offers to link this Telegram account once someone has signed in. */
export function TelegramLinkBanner() {
  const t = useTranslations('telegram');
  const session = useTelegramSession();
  const { user, setUser } = useAuth();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState(true);

  useEffect(() => {
    if (!session) return;
    try { setDismissed(localStorage.getItem(DISMISS_KEY(session.id)) === '1'); } catch { setDismissed(false); }
    // Re-read only when the Telegram account changes.
  }, [session?.id]);

  if (!session || !user || user.telegramLinked || dismissed) return null;

  const dismiss = () => {
    setDismissed(true);
    try { localStorage.setItem(DISMISS_KEY(session.id), '1'); } catch { /* storage unavailable: hidden for now only */ }
  };
  async function link() {
    setBusy(true);
    setError(null);
    try {
      setUser(await profileService.linkTelegram(session!.initData));
      haptic.success();
      askToSendMessages();
      toast.success(t('linkedOneTap'));
    } catch (e) { haptic.error(); setError(errorMessage(e)); } finally { setBusy(false); }
  }

  return (
    <div role="region" aria-label={t('linkRegion')} className="mb-6 rounded-2xl border border-[#229ED9]/30 bg-[#229ED9]/[0.07] p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[#229ED9] text-white"><Send className="size-5" aria-hidden /></span>
        <div className="min-w-0 flex-1">
          <p className="font-bold">{session.username ? t('linkTitleNamed', { username: session.username }) : t('linkTitle')}</p>
          <p className="mt-0.5 text-sm text-ink-soft">{t('linkBody')}</p>
          {error && <div className="mt-3"><FormAlert>{error}</FormAlert></div>}
          <div className="mt-3 flex flex-wrap gap-2">
            <Button type="button" onClick={link} loading={busy} className="!bg-[#229ED9] hover:!bg-[#1c8cc2]"><Link2 className="size-4" aria-hidden />{t('link')}</Button>
            <Button type="button" variant="ghost" onClick={dismiss}>{t('notNow')}</Button>
          </div>
        </div>
        <button type="button" onClick={dismiss} aria-label={t('dismiss')} className="grid size-8 place-items-center rounded-lg text-ink-muted hover:bg-white/60"><X className="size-4" aria-hidden /></button>
      </div>
    </div>
  );
}

/** Settings: the link status, with linking (inside Telegram) and unlinking. */
export function TelegramCard({ user }: { user: User }) {
  const t = useTranslations('telegram');
  const session = useTelegramSession();
  const { setUser } = useAuth();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(fn: () => Promise<User>, done: string) {
    setBusy(true);
    setError(null);
    try { setUser(await fn()); setConfirming(false); toast.success(done); } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  }

  return (
    <Card>
      <CardHeader title="Telegram" description={t('cardDescription')} />
      <div className="space-y-4 p-5 sm:p-6">
        {error && <FormAlert>{error}</FormAlert>}
        {user.telegramLinked ? (
          <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="flex items-center gap-2 font-semibold"><span className="grid size-8 place-items-center rounded-full bg-[#229ED9] text-white"><Send className="size-4" aria-hidden /></span>
              {user.telegramUsername ? t('linkedAs', { username: user.telegramUsername }) : t('linked')}
            </p>
            {confirming ? (
              <div className="flex gap-2">
                <Button type="button" variant="danger" loading={busy} onClick={() => run(profileService.unlinkTelegram, t('unlinked'))}>{t('confirmUnlink')}</Button>
                <Button type="button" variant="ghost" onClick={() => setConfirming(false)}>{t('cancel')}</Button>
              </div>
            ) : (
              <Button type="button" variant="secondary" onClick={() => setConfirming(true)}><Unlink className="size-4" aria-hidden />{t('unlink')}</Button>
            )}
          </div>
          {!user.isStaff && user.telegramUsername && <p className="text-sm text-ink-soft">{t('bidName')}</p>}
          {!user.isStaff && (
            <div className="border-t border-line pt-4">
              <Checkbox
                label={<><span className="font-semibold text-night">{t('alerts')}</span><br />{t('alertsBody', { bot: TELEGRAM_BOT })}</>}
                checked={user.telegramAlerts ?? true} disabled={busy}
                onChange={(e) => { const on = e.target.checked; void run(() => profileService.setTelegramAlerts(on), t(on ? 'alertsOn' : 'alertsOff')); }}
              />
            </div>
          )}
          </>
        ) : session ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-ink-soft">{session.username ? t('inTelegramNamed', { username: session.username }) : t('inTelegram')}</p>
            <Button type="button" loading={busy} onClick={() => run(async () => { const u = await profileService.linkTelegram(session.initData); askToSendMessages(); return u; }, t('linkedDone'))} className="!bg-[#229ED9] hover:!bg-[#1c8cc2]"><Link2 className="size-4" aria-hidden />{t('linkThis')}</Button>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-ink-soft">{t('connect.cardIntro')}</p>
            <ConnectTelegram onLinked={(u) => { setUser(u); toast.success(t('connect.done')); }} />
          </div>
        )}
      </div>
    </Card>
  );
}

const CONNECT_DISMISS_KEY = (userId: string) => `mella:telegram-connect-dismissed:${userId}`;

/**
 * Dashboard, in an ordinary browser: invites customers who have not connected Telegram yet.
 * "Not now" hides it on this device. Inside Telegram the one-tap TelegramLinkBanner is used instead.
 */
export function TelegramConnectBanner() {
  const t = useTranslations('telegram');
  const session = useTelegramSession();
  const { user, setUser } = useAuth();
  const toast = useToast();
  const [dismissed, setDismissed] = useState(true);
  const [open, setOpen] = useState(false);
  const userId = user?.id;

  useEffect(() => {
    if (!userId) return;
    try { setDismissed(localStorage.getItem(CONNECT_DISMISS_KEY(userId)) === '1'); } catch { setDismissed(false); }
  }, [userId]);

  if (session || !user || user.isStaff || user.telegramLinked || dismissed) return null;

  const dismiss = () => {
    setDismissed(true);
    try { localStorage.setItem(CONNECT_DISMISS_KEY(user.id), '1'); } catch { /* storage unavailable: hidden for now only */ }
  };

  return (
    <div role="region" aria-label={t('connect.bannerTitle')} className="mb-6 rounded-2xl border border-[#229ED9]/30 bg-[#229ED9]/[0.07] p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[#229ED9] text-white"><Send className="size-5" aria-hidden /></span>
        <div className="min-w-0 flex-1">
          <p className="font-bold">{t('connect.bannerTitle')}</p>
          <p className="mt-0.5 text-sm text-ink-soft">{t('connect.bannerBody')}</p>
          <div className="mt-3">
            {open
              ? <ConnectTelegram autoStart onLinked={(u) => { setUser(u); toast.success(t('connect.done')); }} onUnavailable={() => setDismissed(true)} />
              : (
                <div className="flex flex-wrap gap-2">
                  <Button type="button" onClick={() => setOpen(true)} className="!bg-[#229ED9] hover:!bg-[#1c8cc2]"><Send className="size-4" aria-hidden />{t('connect.button')}</Button>
                  <Button type="button" variant="ghost" onClick={dismiss}>{t('notNow')}</Button>
                </div>
              )}
          </div>
        </div>
        <button type="button" onClick={dismiss} aria-label={t('dismiss')} className="grid size-8 place-items-center rounded-lg text-ink-muted hover:bg-white/60"><X className="size-4" aria-hidden /></button>
      </div>
    </div>
  );
}
