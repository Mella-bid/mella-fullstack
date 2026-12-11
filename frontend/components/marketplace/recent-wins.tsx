'use client';

import { ArrowRight, Trophy } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { LotImage } from '@/components/ui/lot-image';
import { useDateFormat } from '@/hooks/use-date-format';
import { Link } from '@/i18n/navigation';
import { etb } from '@/lib/format';
import type { PublicAuction } from '@/types/admin';

/**
 * "Recently won": finished auctions and what they sold for, in a row you can swipe. Real results only;
 * winners are never named here. Nothing shows until there is something to show.
 */
export function RecentWins({ lots }: { lots: PublicAuction[] }) {
  const t = useTranslations('market.wins');
  const date = useDateFormat().date;
  if (lots.length === 0) return null;
  return (
    <section aria-labelledby="wins-title" className="bg-white">
      <div className="mx-auto max-w-7xl px-5 py-8 sm:px-8 sm:py-12">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h2 id="wins-title" className="flex items-center gap-2 font-display text-[clamp(1.35rem,3vw,2rem)] font-extrabold leading-tight">
              <Trophy className="size-6 text-marigold-500" aria-hidden />{t('title')}
            </h2>
            <p className="mt-0.5 text-sm text-ink-soft">{t('lead')}</p>
          </div>
          <Link href="/auctions?phase=ended" className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-blue-700 hover:underline">{t('seeAll')}<ArrowRight className="size-4" aria-hidden /></Link>
        </div>
        <ul className="no-scrollbar -mx-5 mt-5 flex snap-x gap-3 overflow-x-auto px-5 pb-1 sm:mx-0 sm:px-0">
          {lots.map((a) => (
            <li key={a.id} className="w-44 shrink-0 snap-start sm:w-52">
              <Link href={`/auctions/${a.id}`} className="group block overflow-hidden rounded-2xl border border-line bg-white hover:shadow-[var(--shadow-pop)]">
                <span className="relative block aspect-square bg-paper-deep">
                  <LotImage src={a.coverImageUrl} loading="lazy" decoding="async" className="size-full object-cover" />
                  <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-marigold-400 px-2 py-0.5 text-[0.7rem] font-bold text-night"><Trophy className="size-3" aria-hidden />{t('wonFor')}</span>
                  <span className="absolute bottom-2 right-2 rounded-lg bg-night/85 px-2 py-1 font-display text-sm font-extrabold tabular text-white">{etb(a.winningAmount)}</span>
                </span>
                <span className="block p-3">
                  <span className="line-clamp-2 min-h-[2.5em] text-sm font-bold leading-snug group-hover:text-blue-800">{a.title}</span>
                  <span className="mt-1 block text-xs text-ink-muted">{t('ended', { date: date(a.endsAt) })}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
