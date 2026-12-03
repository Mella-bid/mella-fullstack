'use client';

import { Link2, Send, Unlink, UserPlus, X } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Button, buttonStyles } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/field';
import { Card, CardHeader, FormAlert } from '@/components/ui/primitives';
import { useAuth } from '@/hooks/use-auth';
import { useToast } from '@/hooks/use-toast';
import { ApiError } from '@/lib/api';
import { errorMessage } from '@/lib/forms';
import { miniAppLink, TELEGRAM_BOT, type TelegramWebApp } from '@/lib/telegram';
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
  return { tg, initData: tg.initData, name: u?.first_name || 'there', username: u?.username ?? null, id: u?.id ?? null };
}

const code = (e: unknown) => (e instanceof ApiError ? e.code : undefined);

/** Login page, inside Telegram only: one tap for customers whose Telegram is already linked. */
export function ContinueWithTelegram() {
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
      router.replace(safeNext(params.get('next')));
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
          <p className="font-bold">Welcome to Mella, {session.name}!</p>
          <p className="mt-1 text-sm text-ink-soft">There’s no Mella account for this Telegram yet. Create one in about a minute: your name is filled in from Telegram, and you’ll sign in here with one tap from then on.</p>
        </div>
        <Link href="/register" className={buttonStyles('primary', 'lg', 'w-full !bg-[#229ED9] hover:!bg-[#1c8cc2]')}><UserPlus className="size-4" aria-hidden />Create my Mella account</Link>
        <p className="text-sm text-ink-soft"><strong>Already have an account?</strong> Sign in below with your email or phone, and we’ll offer to link this Telegram.</p>
      </div>
    );
  }

  return (
    <div className="mb-6 space-y-3">
      <Button type="button" size="lg" className="w-full !bg-[#229ED9] hover:!bg-[#1c8cc2]" onClick={go} loading={busy}>
        <Send className="size-4" aria-hidden />Continue as {session.name} with Telegram
      </Button>
      {message && <FormAlert>{message}</FormAlert>}
      <p className="flex items-center gap-3 text-xs font-semibold uppercase tracking-wider text-ink-muted"><span className="h-px flex-1 bg-line" />or<span className="h-px flex-1 bg-line" /></p>
    </div>
  );
}

const DISMISS_KEY = (tgId: number | null) => `mella:telegram-link-dismissed:${tgId ?? 'unknown'}`;

/** Dashboard, inside Telegram only: offers to link this Telegram account once someone has signed in. */
export function TelegramLinkBanner() {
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
      toast.success('Telegram linked. Next time, sign in here with one tap.');
    } catch (e) { haptic.error(); setError(errorMessage(e)); } finally { setBusy(false); }
  }

  return (
    <div role="region" aria-label="Link Telegram" className="mb-6 rounded-2xl border border-[#229ED9]/30 bg-[#229ED9]/[0.07] p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[#229ED9] text-white"><Send className="size-5" aria-hidden /></span>
        <div className="min-w-0 flex-1">
          <p className="font-bold">Link this Telegram account{session.username ? ` (@${session.username})` : ''}?</p>
          <p className="mt-0.5 text-sm text-ink-soft">Next time you open Mella in Telegram, you can sign in with one tap. Telegram confirms it’s you; we never see your Telegram password or messages.</p>
          {error && <div className="mt-3"><FormAlert>{error}</FormAlert></div>}
          <div className="mt-3 flex flex-wrap gap-2">
            <Button type="button" onClick={link} loading={busy} className="!bg-[#229ED9] hover:!bg-[#1c8cc2]"><Link2 className="size-4" aria-hidden />Link Telegram</Button>
            <Button type="button" variant="ghost" onClick={dismiss}>Not now</Button>
          </div>
        </div>
        <button type="button" onClick={dismiss} aria-label="Dismiss" className="grid size-8 place-items-center rounded-lg text-ink-muted hover:bg-white/60"><X className="size-4" aria-hidden /></button>
      </div>
    </div>
  );
}

/** Settings: the link status, with linking (inside Telegram) and unlinking. */
export function TelegramCard({ user }: { user: User }) {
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
      <CardHeader title="Telegram" description="Sign in from the Mella Mini App with one tap. Telegram confirms who you are; we never see your Telegram password or messages." />
      <div className="space-y-4 p-5 sm:p-6">
        {error && <FormAlert>{error}</FormAlert>}
        {user.telegramLinked ? (
          <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="flex items-center gap-2 font-semibold"><span className="grid size-8 place-items-center rounded-full bg-[#229ED9] text-white"><Send className="size-4" aria-hidden /></span>
              Linked{user.telegramUsername ? <span className="text-ink-soft"> as @{user.telegramUsername}</span> : null}
            </p>
            {confirming ? (
              <div className="flex gap-2">
                <Button type="button" variant="danger" loading={busy} onClick={() => run(profileService.unlinkTelegram, 'Telegram unlinked.')}>Yes, unlink</Button>
                <Button type="button" variant="ghost" onClick={() => setConfirming(false)}>Cancel</Button>
              </div>
            ) : (
              <Button type="button" variant="secondary" onClick={() => setConfirming(true)}><Unlink className="size-4" aria-hidden />Unlink</Button>
            )}
          </div>
          {!user.isStaff && (
            <div className="border-t border-line pt-4">
              <Checkbox
                label={<><span className="font-semibold text-night">Send me alerts on Telegram</span><br />New auctions, when you’re outbid, when bidding opens or is about to close, and news about your payments and refunds. Nothing arriving? Open @{TELEGRAM_BOT} and press Start.</>}
                checked={user.telegramAlerts ?? true} disabled={busy}
                onChange={(e) => { const on = e.target.checked; void run(() => profileService.setTelegramAlerts(on), on ? 'Telegram alerts are on.' : 'Telegram alerts are off.'); }}
              />
            </div>
          )}
          </>
        ) : session ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-ink-soft">You’re in Telegram{session.username ? ` as @${session.username}` : ''}. Link it to this Mella account?</p>
            <Button type="button" loading={busy} onClick={() => run(async () => { const u = await profileService.linkTelegram(session.initData); askToSendMessages(); return u; }, 'Telegram linked.')} className="!bg-[#229ED9] hover:!bg-[#1c8cc2]"><Link2 className="size-4" aria-hidden />Link this Telegram</Button>
          </div>
        ) : (
          <p className="text-sm text-ink-soft">
            Not linked. Open Mella in Telegram, sign in, and tap <strong>Link Telegram</strong>.{' '}
            <a href={miniAppLink()} target="_blank" rel="noopener noreferrer" className="font-semibold text-blue-700 underline underline-offset-2">Open Mella in Telegram</a>
          </p>
        )}
      </div>
    </Card>
  );
}
