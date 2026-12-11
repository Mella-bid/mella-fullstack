'use client';

import { LotImage } from '@/components/ui/lot-image';
import { CalendarClock, MapPin, Tag } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Card, CardHeader } from '@/components/ui/primitives';
import { StatusBadge } from '@/components/ui/status';
import { useDateFormat } from '@/hooks/use-date-format';
import { auctionBadgeStatus, etb } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { PublicAuction, PublicBid } from '@/types/admin';
import { GoalBar, TimingLine } from './auction-card';

/** Gallery + key facts shared by the public auction page and the customer's auction room. */
export function AuctionShowcase({ a, withAbout = true }: { a: PublicAuction; withAbout?: boolean }) {
  const t = useTranslations('auctions');
  const ts = useTranslations('auctions.showcase');
  const when = useDateFormat().dateTime;
  const images = a.images ?? [];
  const [active, setActive] = useState(0);
  const nextMin = a.currentBidAmount ? Number(a.currentBidAmount) + Number(a.minIncrement) : Number(a.startingBid);

  return (
    <div className="space-y-6">
      <div className="overflow-hidden rounded-[1.25rem] border border-line bg-white">
        <div className="relative isolate aspect-[4/3] overflow-hidden bg-paper-deep sm:aspect-[16/10]">
          {/* A soft, blurred copy of the photo fills the frame, so the whole item shows without grey bars. */}
          {images[active] && (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={`bg-${images[active]}`} src={images[active]} alt="" aria-hidden className="absolute inset-0 -z-10 size-full scale-110 object-cover opacity-60 blur-2xl" />
          )}
          <LotImage src={images[active]} alt={images[active] ? ts('photoAlt', { title: a.title, n: active + 1, total: images.length }) : ''} className="size-full object-contain drop-shadow-sm" iconClassName="size-10" />
        </div>
        {images.length > 1 && (
          <ul className="flex gap-2 overflow-x-auto border-t border-line p-3" aria-label={ts('photos')}>
            {images.map((src, i) => (
              <li key={src}>
                <button type="button" onClick={() => setActive(i)} aria-label={ts('showPhoto', { n: i + 1 })} aria-pressed={i === active}
                  className={cn('block size-16 overflow-hidden rounded-lg border-2', i === active ? 'border-blue-600' : 'border-transparent opacity-75 hover:opacity-100')}>
                  <LotImage src={src} loading="lazy" className="size-full object-cover" iconClassName="size-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div>
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={auctionBadgeStatus(a)} />
          {a.category && <span className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700"><Tag className="size-3.5" aria-hidden />{a.category.name}</span>}
          <span className="text-xs font-semibold text-ink-muted">{t.has(`conditions.${a.condition}` as never) ? t(`conditions.${a.condition}` as never) : a.condition}</span>
          {a.location && <span className="inline-flex items-center gap-1 text-xs text-ink-muted"><MapPin className="size-3.5" aria-hidden />{a.location}</span>}
        </div>
        <h1 className="display-wide mt-3 text-3xl font-extrabold leading-tight sm:text-4xl">{a.title}</h1>
        <p className="mt-2 max-w-2xl text-lg text-ink-soft">{a.summary}</p>
      </div>

      {a.status === 'CANCELLED' && a.cancelReason && (
        <div role="status" className="rounded-xl border border-coral-500/30 bg-coral-50 p-4 text-sm text-coral-700"><p className="font-bold">{ts('cancelledTitle')}</p><p className="mt-0.5">{ts('cancelledBody', { reason: a.cancelReason })}</p></div>
      )}

      <div className="ticket rounded-[1.25rem] bg-indigo-ink p-5 text-white sm:p-6" style={{ ['--notch-y' as string]: '50%' }}>
        <dl className="grid grid-cols-2 gap-5 sm:grid-cols-4">
          <div><dt className="text-xs text-blue-200">{t(a.currentBidAmount ? 'currentBid' : 'startingBid')}</dt><dd className="display-wide mt-1 font-display text-xl font-extrabold tabular sm:text-2xl">{etb(a.currentBidAmount ?? a.startingBid)}</dd></div>
          <div><dt className="text-xs text-blue-200">{ts(a.status === 'COMPLETED' ? 'winningBid' : 'nextBidFrom')}</dt><dd className="mt-1 text-lg font-bold tabular">{a.status === 'COMPLETED' ? etb(a.winningAmount) : etb(nextMin)}</dd></div>
          <div><dt className="text-xs text-blue-200">{t('registrationFee')}</dt><dd className="mt-1 text-lg font-bold tabular text-marigold-300">{etb(a.registrationFee)}</dd></div>
          <div><dt className="text-xs text-blue-200">{ts('bids')}</dt><dd className="mt-1 text-lg font-bold tabular">{a.bidCount}</dd></div>
        </dl>
        <div className="mt-5 [&_*]:!text-blue-100"><GoalBar confirmed={a.confirmedRegistrations} goal={a.registrationGoal} /></div>
        <p className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-blue-100">
          <span className="inline-flex items-center gap-1.5 font-semibold text-white"><CalendarClock className="size-4" aria-hidden /><span className="tabular"><TimingLine a={a} /></span></span>
          <span>{ts('opens', { date: when(a.startsAt) })}</span>
          <span>{ts('closes', { date: when(a.endsAt) })}</span>
          {a.registrationClosesAt && <span>{ts('registrationCloses', { date: when(a.registrationClosesAt) })}</span>}
        </p>
      </div>

      {withAbout && <AuctionAbout a={a} />}
    </div>
  );
}

/** The seller's description and specification table. */
export function AuctionAbout({ a }: { a: PublicAuction }) {
  const ts = useTranslations('auctions.showcase');
  if (!a.description) return null;
  return (
        <Card>
          <CardHeader title={ts('about')} />
          <div className="space-y-5 p-5 sm:p-6">
            <p className="whitespace-pre-line text-ink-soft">{a.description}</p>
            {!!a.specifications?.length && (
              <dl className="divide-y divide-line overflow-hidden rounded-xl border border-line">
                {a.specifications.map((s) => (
                  <div key={s.label} className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-3 px-4 py-2.5 text-sm">
                    <dt className="font-semibold text-ink-soft">{s.label}</dt><dd className="font-medium">{s.value}</dd>
                  </div>
                ))}
              </dl>
            )}
          </div>
        </Card>
  );
}

/** `me`: the signed-in bidder, whose own bids show their full name. Everyone else’s is partly hidden by the API. */
export function BidHistory({ bids, me }: { bids: PublicBid[]; me?: { number: number; username?: string | null } | null }) {
  const t = useTranslations('auctions.bids');
  const ta = useTranslations('auctions');
  const name = (b: PublicBid) => {
    const mine = !!me && b.bidderNumber === me.number;
    const label = mine && me.username ? `@${me.username}` : b.bidder.startsWith('@') ? b.bidder : ta('bidder', { number: b.bidderNumber });
    return mine ? `${label} ${t('you')}` : label;
  };
  const format = useDateFormat();
  if (!bids.length) return <p className="px-5 py-8 text-center text-sm text-ink-muted sm:px-6">{t('empty')}</p>;
  return (
    <ol className="divide-y divide-line" aria-label={t('label')}>
      {bids.map((b, i) => (
        <li key={b.id} className={cn('flex items-center gap-3 px-5 py-3 sm:px-6', b.voided && 'opacity-55')}>
          <span className={cn('grid size-8 shrink-0 place-items-center rounded-lg text-xs font-bold tabular', i === 0 && !b.voided ? 'bg-marigold-400 text-indigo-deep' : 'bg-paper-deep text-ink-soft')}>#{b.sequence}</span>
          <div className="min-w-0 flex-1">
            <p className={cn('text-sm font-bold tabular', b.voided && 'line-through')}>{etb(b.amount)}</p>
            <p className="text-xs text-ink-muted">{name(b)}{b.voided ? ` · ${t('voided')}` : ''}</p>
          </div>
          <time dateTime={b.createdAt} className="text-xs text-ink-muted tabular">{format.time(b.createdAt)}</time>
        </li>
      ))}
    </ol>
  );
}
