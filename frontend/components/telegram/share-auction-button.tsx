'use client';

import { Share2 } from 'lucide-react';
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
  const toast = useToast();

  async function share() {
    const text = `${title} on Mella`;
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
      toast.success('Link copied. Paste it anywhere to share this auction.');
    } catch {
      toast.error('Could not copy the link. Copy it from the address bar instead.');
    }
  }

  return (
    <button
      type="button"
      onClick={share}
      className={cn('inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-semibold text-blue-700 hover:bg-blue-50', className)}
    >
      <Share2 className="size-4" aria-hidden />Share
    </button>
  );
}
