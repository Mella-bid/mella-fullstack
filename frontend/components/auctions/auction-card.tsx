'use client';

import { Gavel, ImageOff, Users } from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { StatusBadge } from '@/components/ui/status';
import { ClockLabel, ClockValue } from '@/components/marketplace/clock';
import { auctionBadgeStatus, etb } from '@/lib/format';
import { countdownOf } from '@/lib/marketplace';
import type { PublicAuction } from '@/types/admin';

/** Goal progress, the brand's core idea: an auction only runs once enough people have registered. */
export function GoalBar({ confirmed, goal, compact }: { confirmed: number; goal: number; compact?: boolean }) {
  const t = useTranslations('auctions');
  const pct = Math.min(100, Math.round((confirmed / Math.max(goal, 1)) * 100));
  return (
    <div>
      {!compact && (
        <div className="mb-1.5 flex items-baseline justify-between text-xs font-semibold text-ink-soft">
          <span className="inline-flex items-center gap-1.5"><Users className="size-3.5" aria-hidden />{t('goalProgress', { confirmed, goal })}</span>
          <span className="tabular">{pct}%</span>
        </div>
      )}
      <div className="h-2 overflow-hidden rounded-full bg-paper-deep" role="progressbar" aria-valuemin={0} aria-valuemax={goal} aria-valuenow={confirmed} aria-label={t('goalLabel')}>
        <div className={pct >= 100 ? 'h-full rounded-full bg-leaf-500' : 'h-full rounded-full bg-blue-600'} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

/** "in 3 hours" / "2 days ago", in the reader's language. */
export function useRelative() {
  const t = useTranslations('auctions.relative');
  return (iso: string, now = Date.now()) => {
    const diff = new Date(iso).getTime() - now;
    const abs = Math.abs(diff);
    const units = [[86_400_000, 'Days'], [3_600_000, 'Hours'], [60_000, 'Minutes']] as const;
    for (const [ms, name] of units) {
      if (abs >= ms) return t(`${diff > 0 ? 'future' : 'past'}${name}`, { n: Math.round(abs / ms) });
    }
    return t(diff > 0 ? 'soon' : 'justNow');
  };
}

/**
 * One line on where an auction stands, with the same live clock as the marketplace:
 * "Opens in 2d 04h 15m", "Ends in 03:12:08", "Opens after 3 more registrations", "Bidding paused".
 */
export function TimingLine({ a }: { a: Pick<PublicAuction, 'status' | 'startsAt' | 'endsAt' | 'confirmedRegistrations' | 'registrationGoal'> }) {
  const t = useTranslations('auctions.timing');
  const relative = useRelative();
  const clock = countdownOf(a);
  if (clock) return <><ClockLabel clock={clock} />{' '}<ClockValue clock={clock} /></>;
  if (a.status === 'PUBLISHED') return <>{t('missed')}</>;
  if (a.status === 'PAUSED') return <>{t('paused')}</>;
  if (a.status === 'CLOSED') return <>{t('closed')}</>;
  if (a.status === 'COMPLETED') return <>{t('ended', { when: relative(a.endsAt) })}</>;
  return <>{t(a.status === 'CANCELLED' ? 'cancelled' : 'paused')}</>;
}

export function AuctionCard({ a, href }: { a: PublicAuction; href: string }) {
  const t = useTranslations('auctions');
  return (
    <Link href={href} className="group flex flex-col overflow-hidden rounded-[1.1rem] border border-line bg-white transition-[box-shadow,border-color] hover:border-blue-300 hover:shadow-[var(--shadow-pop)]">
      <div className="relative aspect-[4/3] bg-paper-deep">
        {a.coverImageUrl
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={a.coverImageUrl} alt="" className="size-full object-cover transition-transform duration-500 group-hover:scale-[1.03]" loading="lazy" />
          : <div className="grid size-full place-items-center text-ink-muted"><ImageOff className="size-8" aria-hidden /></div>}
        <div className="absolute left-3 top-3"><StatusBadge status={auctionBadgeStatus(a)} className="bg-white/95 shadow-sm" /></div>
      </div>
      <div className="flex flex-1 flex-col p-5">
        {a.category && <p className="text-xs font-semibold uppercase tracking-wide text-blue-700">{a.category.name}</p>}
        <h3 className="mt-1 text-lg font-bold leading-snug group-hover:text-blue-800">{a.title}</h3>
        <p className="mt-1 line-clamp-2 text-sm text-ink-soft">{a.summary}</p>
        <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
          <div><dt className="text-xs text-ink-muted">{t(a.currentBidAmount ? 'currentBid' : 'startingBid')}</dt><dd className="font-bold tabular">{etb(a.currentBidAmount ?? a.startingBid)}</dd></div>
          <div><dt className="text-xs text-ink-muted">{t('registrationFee')}</dt><dd className="font-bold tabular">{etb(a.registrationFee)}</dd></div>
        </dl>
        <div className="mt-4"><GoalBar confirmed={a.confirmedRegistrations} goal={a.registrationGoal} /></div>
        <p className="mt-auto flex items-center gap-1.5 pt-4 text-xs font-semibold text-ink-muted"><Gavel className="size-3.5" aria-hidden /><TimingLine a={a} />{a.bidCount > 0 && ` · ${t('bidCount', { count: a.bidCount })}`}</p>
      </div>
    </Link>
  );
}
