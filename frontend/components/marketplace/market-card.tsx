import { Clock, Gavel, ImageOff } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { Countdown } from '@/components/landing/countdown';
import { etb } from '@/lib/format';
import { countdownOf, priceOf } from '@/lib/marketplace';
import { cn } from '@/lib/utils';
import type { PublicAuction } from '@/types/admin';

function StatusPill({ status }: { status: PublicAuction['status'] }) {
  const t = useTranslations('market.pill');
  if (status === 'LIVE') {
    return <span className="inline-flex items-center gap-1.5 rounded-full bg-coral-500 px-2.5 py-1 text-[0.7rem] font-bold uppercase tracking-wider text-white shadow-sm"><span className="size-1.5 rounded-full bg-white animate-pulse-dot" aria-hidden />{t('LIVE')}</span>;
  }
  const tones: Record<string, string> = { PUBLISHED: 'bg-white text-blue-800', PAUSED: 'bg-marigold-300 text-night', COMPLETED: 'bg-night text-white' };
  const label = t.has(status as 'LIVE') ? t(status as 'LIVE') : status;
  const tone = tones[status] ?? 'bg-white text-ink-soft';
  return <span className={cn('rounded-full px-2.5 py-1 text-[0.7rem] font-bold uppercase tracking-wider shadow-sm', tone)}>{label}</span>;
}

/** One lot in the marketplace grid. Real data only: photo, price, countdown, bids and entry fee. */
export function MarketCard({ a, href = `/auctions/${a.id}`, priority }: { a: PublicAuction; href?: string; priority?: boolean }) {
  const t = useTranslations('market');
  const price = priceOf(a);
  const clock = countdownOf(a);
  const live = a.status === 'LIVE';
  const fee = Number(a.registrationFee);
  return (
    <Link
      href={href}
      className={cn(
        'group flex flex-col overflow-hidden rounded-[1.1rem] border bg-white transition-[box-shadow,border-color,transform] duration-200 hover:-translate-y-0.5 hover:shadow-[var(--shadow-pop)] focus-visible:-translate-y-0.5',
        live ? 'border-coral-500/50 ring-1 ring-coral-500/20' : 'border-line hover:border-blue-300',
      )}
    >
      <div className="relative aspect-[4/3] overflow-hidden bg-paper-deep">
        {a.coverImageUrl
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={a.coverImageUrl} alt="" loading={priority ? 'eager' : 'lazy'} decoding="async" className="size-full object-cover transition-transform duration-500 group-hover:scale-[1.04]" />
          : <div className="grid size-full place-items-center text-ink-muted"><ImageOff className="size-8" aria-hidden /></div>}
        <div className="absolute left-3 top-3"><StatusPill status={a.status} /></div>
        {clock && (
          <div className={cn('absolute bottom-3 left-3 inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-bold tabular shadow-sm backdrop-blur', live ? 'bg-night/85 text-white' : 'bg-white/90 text-night')}>
            <Clock className="size-3.5" aria-hidden /><span className="font-semibold opacity-75">{t(`clock.${clock.label}`)}</span><Countdown to={clock.to} endedLabel={t('now')} />
          </div>
        )}
      </div>
      <div className="flex flex-1 flex-col p-4">
        <p className="truncate text-[0.72rem] font-semibold uppercase tracking-wide text-blue-700">{a.category?.name ?? t('auction')}{a.location ? <span className="font-medium normal-case tracking-normal text-ink-muted"> · {a.location}</span> : null}</p>
        <h3 className="mt-1 line-clamp-2 min-h-[2.6em] font-bold leading-snug group-hover:text-blue-800">{a.title}</h3>
        <div className="mt-3 flex items-end justify-between gap-3">
          <div>
            <p className="text-xs text-ink-muted">{t(`price.${price.label}`)}</p>
            <p className={cn('font-display text-xl font-extrabold tabular leading-tight', live && 'text-coral-700')}>{etb(price.amount)}</p>
          </div>
          {a.bidCount > 0 && <p className="inline-flex items-center gap-1 pb-0.5 text-xs font-semibold text-ink-soft"><Gavel className="size-3.5" aria-hidden />{t('bids', { count: a.bidCount })}</p>}
        </div>
        <div className="mt-auto pt-3">
          <p className="border-t border-line pt-3 text-xs text-ink-muted">
            {fee > 0 ? t.rich('entryFee', { amount: etb(a.registrationFee), b: (c) => <span className="font-semibold text-ink-soft">{c}</span> }) : <span className="font-semibold text-leaf-700">{t('freeEntry')}</span>}
          </p>
        </div>
      </div>
    </Link>
  );
}

export function MarketCardSkeleton() {
  return (
    <div className="overflow-hidden rounded-[1.1rem] border border-line bg-white" aria-hidden>
      <div className="aspect-[4/3] animate-pulse bg-paper-deep" />
      <div className="space-y-2.5 p-4">
        <div className="h-3 w-1/3 animate-pulse rounded bg-paper-deep" />
        <div className="h-4 w-4/5 animate-pulse rounded bg-paper-deep" />
        <div className="h-6 w-1/2 animate-pulse rounded bg-paper-deep" />
      </div>
    </div>
  );
}
