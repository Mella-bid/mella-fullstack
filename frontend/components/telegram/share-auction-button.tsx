'use client';

import { Link2, MessageCircle, Send, Share2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useToast } from '@/hooks/use-toast';
import { auctionStartParam, miniAppLink, telegramShareUrl } from '@/lib/telegram';
import { haptic, telegramWebApp } from '@/lib/telegram-runtime';
import { cn } from '@/lib/utils';

/**
 * Shares an auction.
 * - Inside the Telegram Mini App: Telegram's own share screen, with a link that opens the Mini App
 *   straight on this auction (t.me/MellaBidsBot?startapp=auction_<id>).
 * - In a browser: the phone's share menu where available, otherwise the web link is copied.
 */
export function ShareAuctionButton({ id, title, className }: { id: string; title: string; className?: string }) {
  const t = useTranslations('share');
  const toast = useToast();

  async function share() {
    const text = t('text', { title });
    const tg = telegramWebApp();
    if (tg?.openTelegramLink) {
      haptic.tap();
      tg.openTelegramLink(telegramShareUrl(miniAppLink(auctionStartParam(id)), text));
      return;
    }
    const url = `${window.location.origin}/auctions/${id}`;
    if (typeof navigator.share === 'function') {
      try { await navigator.share({ title, text, url }); } catch { /* the person closed the share menu */ }
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      toast.success(t('copied'));
    } catch {
      toast.error(t('copyFailed'));
    }
  }

  return (
    <button
      type="button"
      onClick={share}
      className={cn('inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-semibold text-blue-700 hover:bg-blue-50', className)}
    >
      <Share2 className="size-4" aria-hidden />{t('button')}
    </button>
  );
}

/** Facebook's "f" (the icon set has no brand marks). */
function Facebook({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden>
      <path d="M13.5 21v-7.5h2.6l.4-3h-3V8.6c0-.9.3-1.5 1.6-1.5h1.6V4.4c-.3 0-1.2-.1-2.3-.1-2.3 0-3.9 1.4-3.9 4V10.5H7.9v3h2.6V21h3z" />
    </svg>
  );
}

/** The public link to an auction, as people outside Mella will open it. */
const auctionUrl = (id: string) => `${window.location.origin}/auctions/${id}`;

/**
 * "Share with friends": one labelled button per app people here actually use, plus Copy link.
 * The links are built when tapped, so the page's own address is used.
 */
export function ShareRow({ id, title }: { id: string; title: string }) {
  const t = useTranslations('share');
  const toast = useToast();
  const open = (make: (url: string, text: string) => string) => () => {
    haptic.tap();
    const tg = telegramWebApp();
    const text = t('text', { title });
    const href = make(auctionUrl(id), text);
    if (tg && href.startsWith('https://t.me/') && tg.openTelegramLink) { tg.openTelegramLink(href); return; }
    if (tg?.openLink) { tg.openLink(href); return; }
    window.open(href, '_blank', 'noopener,noreferrer');
  };
  async function copy() {
    try { await navigator.clipboard.writeText(auctionUrl(id)); haptic.success(); toast.success(t('copied')); }
    catch { toast.error(t('copyFailed')); }
  }
  const items = [
    { key: 'telegram', icon: Send, tone: 'bg-[#229ED9] text-white', onClick: open((u, x) => telegramShareUrl(u, x)) },
    { key: 'whatsapp', icon: MessageCircle, tone: 'bg-[#25D366] text-white', onClick: open((u, x) => `https://wa.me/?text=${encodeURIComponent(`${x} ${u}`)}`) },
    { key: 'facebook', icon: Facebook, tone: 'bg-[#1877F2] text-white', onClick: open((u) => `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(u)}`) },
    { key: 'copy', icon: Link2, tone: 'bg-paper-deep text-night', onClick: copy },
  ] as const;
  return (
    <section aria-labelledby={`share-${id}`} className="rounded-[1.25rem] border border-line bg-white p-5 sm:p-6">
      <h2 id={`share-${id}`} className="text-base font-bold">{t('title')}</h2>
      <ul className="mt-4 grid grid-cols-4 gap-2">
        {items.map(({ key, icon: Icon, tone, onClick }) => (
          <li key={key}>
            <button type="button" onClick={onClick} className="flex w-full flex-col items-center gap-1.5 rounded-xl py-2 text-xs font-semibold text-ink-soft hover:bg-paper">
              <span className={cn('grid size-11 place-items-center rounded-full', tone)}><Icon className="size-5" aria-hidden /></span>
              {t(key)}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
