import { Gavel, ImageOff, Users } from 'lucide-react';
import Link from 'next/link';
import { StatusBadge } from '@/components/ui/status';
import { etb, relative } from '@/lib/format';
import type { PublicAuction } from '@/types/admin';

/** Goal progress, the brand's core idea: an auction only runs once enough people have registered. */
export function GoalBar({ confirmed, goal, compact }: { confirmed: number; goal: number; compact?: boolean }) {
  const pct = Math.min(100, Math.round((confirmed / Math.max(goal, 1)) * 100));
  return (
    <div>
      {!compact && (
        <div className="mb-1.5 flex items-baseline justify-between text-xs font-semibold text-ink-soft">
          <span className="inline-flex items-center gap-1.5"><Users className="size-3.5" aria-hidden />{confirmed} of {goal} registrations</span>
          <span className="tabular">{pct}%</span>
        </div>
      )}
      <div className="h-2 overflow-hidden rounded-full bg-paper-deep" role="progressbar" aria-valuemin={0} aria-valuemax={goal} aria-valuenow={confirmed} aria-label="Registrations toward the goal">
        <div className={pct >= 100 ? 'h-full rounded-full bg-leaf-500' : 'h-full rounded-full bg-blue-600'} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export function timingLine(a: Pick<PublicAuction, 'status' | 'startsAt' | 'endsAt'>) {
  if (a.status === 'PUBLISHED') return `Bidding opens ${relative(a.startsAt)}`;
  if (a.status === 'LIVE') return `Closes ${relative(a.endsAt)}`;
  if (a.status === 'PAUSED') return 'Bidding paused';
  if (a.status === 'CLOSED') return 'Bidding closed · results pending';
  if (a.status === 'COMPLETED') return `Ended ${relative(a.endsAt)}`;
  return 'Cancelled';
}

export function AuctionCard({ a, href }: { a: PublicAuction; href: string }) {
  return (
    <Link href={href} className="group flex flex-col overflow-hidden rounded-[1.1rem] border border-line bg-white transition-[box-shadow,border-color] hover:border-blue-300 hover:shadow-[var(--shadow-pop)]">
      <div className="relative aspect-[4/3] bg-paper-deep">
        {a.coverImageUrl
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={a.coverImageUrl} alt="" className="size-full object-cover transition-transform duration-500 group-hover:scale-[1.03]" loading="lazy" />
          : <div className="grid size-full place-items-center text-ink-muted"><ImageOff className="size-8" aria-hidden /></div>}
        <div className="absolute left-3 top-3"><StatusBadge status={a.status} className="bg-white/95 shadow-sm" /></div>
      </div>
      <div className="flex flex-1 flex-col p-5">
        {a.category && <p className="text-xs font-semibold uppercase tracking-wide text-blue-700">{a.category.name}</p>}
        <h3 className="mt-1 text-lg font-bold leading-snug group-hover:text-blue-800">{a.title}</h3>
        <p className="mt-1 line-clamp-2 text-sm text-ink-soft">{a.summary}</p>
        <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
          <div><dt className="text-xs text-ink-muted">{a.currentBidAmount ? 'Current bid' : 'Starting bid'}</dt><dd className="font-bold tabular">{etb(a.currentBidAmount ?? a.startingBid)}</dd></div>
          <div><dt className="text-xs text-ink-muted">Registration fee</dt><dd className="font-bold tabular">{etb(a.registrationFee)}</dd></div>
        </dl>
        <div className="mt-4"><GoalBar confirmed={a.confirmedRegistrations} goal={a.registrationGoal} /></div>
        <p className="mt-auto flex items-center gap-1.5 pt-4 text-xs font-semibold text-ink-muted"><Gavel className="size-3.5" aria-hidden />{timingLine(a)}{a.bidCount > 0 && ` · ${a.bidCount} bid${a.bidCount === 1 ? '' : 's'}`}</p>
      </div>
    </Link>
  );
}
