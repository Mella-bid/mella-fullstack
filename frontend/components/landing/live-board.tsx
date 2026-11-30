'use client';

import { ArrowUpRight } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { etb } from '@/lib/format';
import type { PublicAuction } from '@/types/admin';
import { Countdown } from './countdown';
import { LotImage } from './lot-image';

const REFRESH_MS = 20_000;

/**
 * The live board. Server-rendered with the current lots, then quietly refreshed every 20 seconds
 * (only while the tab is visible) so bids and bid counts move without a reload.
 */
export function LiveBoard({ initial, nextUp }: { initial: PublicAuction[]; nextUp: PublicAuction | null }) {
  const [lots, setLots] = useState(initial);
  const [bumped, setBumped] = useState<Set<string>>(new Set());
  const last = useRef(initial);

  useEffect(() => {
    let stop = false;
    const tick = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const res = await fetch('/api/v1/auctions?phase=live&limit=6', { credentials: 'same-origin' });
        if (!res.ok || stop) return;
        const { items } = (await res.json()) as { items: PublicAuction[] };
        // Briefly highlight the price of any lot that received a new bid.
        setBumped(new Set(items.filter((a) => last.current.find((p) => p.id === a.id)?.bidCount !== a.bidCount).map((a) => a.id)));
        last.current = items;
        setLots(items);
      } catch { /* keep showing the last known board */ }
    };
    const id = setInterval(tick, REFRESH_MS);
    return () => { stop = true; clearInterval(id); };
  }, []);

  if (!lots.length) {
    return (
      <div className="border-y border-white/15 py-12">
        <p className="font-display text-[clamp(1.6rem,3.5vw,2.6rem)] font-black uppercase leading-tight display-wide">Nothing is on the block right now.</p>
        {nextUp ? (
          <p className="mt-4 max-w-2xl text-lg text-white/70">
            Next up: <Link href={`/auctions/${nextUp.id}`} className="font-bold text-white underline decoration-marigold-400 decoration-2 underline-offset-4">{nextUp.title}</Link>. Bidding opens in{' '}
            <Countdown to={nextUp.startsAt} className="font-display font-extrabold tabular text-marigold-300" />. Register before it starts to bid.
          </p>
        ) : (
          <p className="mt-4 max-w-2xl text-lg text-white/70">Live auctions appear here the moment bidding opens. Create an account so you&rsquo;re ready when it does.</p>
        )}
      </div>
    );
  }

  return (
    <ul className="divide-y divide-white/10 border-y border-white/15">
      {lots.map((a) => (
        <li key={a.id}>
          <Link href={`/auctions/${a.id}`} className="group grid grid-cols-[4.5rem_1fr] items-center gap-x-4 gap-y-3 py-5 sm:grid-cols-[6rem_1fr_auto_auto] sm:gap-x-8">
            <LotImage src={a.coverImageUrl} alt="" className="row-span-2 aspect-square sm:row-span-1" sizes="96px" />
            <div className="min-w-0">
              <p className="flex items-center gap-2 text-[0.7rem] font-bold uppercase tracking-[0.18em] text-coral-500">
                <span className="size-2 rounded-full bg-coral-500 animate-pulse-dot" aria-hidden />{a.status === 'PAUSED' ? 'Paused' : 'Live'}
              </p>
              <h3 className="truncate font-display text-xl font-extrabold group-hover:underline">{a.title}</h3>
              <p className="text-sm text-white/60">{a.bidCount} bid{a.bidCount === 1 ? '' : 's'}{a.category ? ` · ${a.category.name}` : ''}</p>
            </div>
            <div className="sm:text-right">
              <p className="text-[0.7rem] font-semibold uppercase tracking-wider text-white/50">{a.currentBidAmount ? 'Current bid' : 'Starting bid'}</p>
              <p className={`font-display text-2xl font-black tabular transition-colors duration-700 ${bumped.has(a.id) ? 'text-marigold-300' : ''}`}>{etb(a.currentBidAmount ?? a.startingBid)}</p>
            </div>
            <div className="col-start-2 flex items-center justify-between gap-6 sm:col-start-auto sm:justify-end">
              <div className="sm:text-right">
                <p className="text-[0.7rem] font-semibold uppercase tracking-wider text-white/50">{a.status === 'PAUSED' ? 'Paused' : 'Closes in'}</p>
                {a.status === 'PAUSED' ? <p className="font-display text-2xl font-black">—</p> : <Countdown to={a.endsAt} className="font-display text-2xl font-black tabular" />}
              </div>
              <span className="grid size-11 shrink-0 place-items-center rounded-full bg-marigold-400 text-night transition-transform group-hover:scale-105"><ArrowUpRight className="size-5" aria-hidden /><span className="sr-only">Bid on {a.title}</span></span>
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}
