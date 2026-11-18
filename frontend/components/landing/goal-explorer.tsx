'use client';

import { CircleCheck, RotateCcw } from 'lucide-react';
import { useId, useState } from 'react';
import { cn, formatEtb } from '@/lib/utils';
import { LOT_ILLUSTRATIONS, type LotKey } from './illustrations';

interface Lot { key: LotKey; name: string; fee: number; goal: number; start: number }

// Illustrative example lots (not live auctions).
const LOTS: Lot[] = [
  { key: 'washer', name: 'Washing machine', fee: 300, goal: 200, start: 2500 },
  { key: 'phone', name: 'Smartphone', fee: 400, goal: 150, start: 6000 },
  { key: 'coffee', name: 'Espresso machine', fee: 250, goal: 120, start: 3500 },
];

export function GoalExplorer() {
  const [lotKey, setLotKey] = useState<LotKey>('washer');
  const [registered, setRegistered] = useState(142);
  const sliderId = useId();
  const lot = LOTS.find((l) => l.key === lotKey)!;
  const Illustration = LOT_ILLUSTRATIONS[lot.key];

  const max = Math.round(lot.goal * 1.3);
  const count = Math.min(registered, max);
  const reached = count >= lot.goal;
  const collected = count * lot.fee;
  const goalPct = (lot.goal / max) * 100;
  const fillPct = (count / max) * 100;

  function pickLot(next: Lot) {
    setLotKey(next.key);
    setRegistered(Math.round(next.goal * 0.71));
  }

  return (
    <section id="goal" aria-labelledby="goal-title" className="mx-auto max-w-7xl px-5 py-20 sm:px-8 lg:py-28">
      <div className="grid gap-12 lg:grid-cols-[0.85fr_1.15fr] lg:items-center lg:gap-16">
        <div>
          <h2 id="goal-title" className="display-wide text-[2rem] font-extrabold leading-[1.08] sm:text-5xl">The goal is the whole&nbsp;idea</h2>
          <p className="mt-5 max-w-md text-lg text-ink-soft">
            Each auction has a registration goal. Drag the slider to see what happens to the auction, and to everyone&rsquo;s fees, as people join.
          </p>
          <p className="mt-4 max-w-md text-sm text-ink-muted">These are example lots to explain the rules. Real auctions show their own fee, goal and dates.</p>
        </div>

        <div className="rounded-[1.5rem] border border-line bg-white p-5 shadow-[var(--shadow-pop)] sm:p-8">
          <div role="radiogroup" aria-label="Choose an example lot" className="grid grid-cols-3 gap-2">
            {LOTS.map((l) => {
              const active = l.key === lotKey;
              return (
                <button
                  key={l.key}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => pickLot(l)}
                  className={cn(
                    'rounded-xl border px-2 py-2.5 text-center text-sm font-semibold transition-colors sm:px-3',
                    active ? 'border-blue-600 bg-blue-600 text-white' : 'border-line-strong bg-white text-ink-soft hover:border-blue-300 hover:bg-blue-50',
                  )}
                >
                  {l.name}
                </button>
              );
            })}
          </div>

          <div className="mt-6 grid items-center gap-6 sm:grid-cols-[9rem_1fr]">
            <div className="mx-auto grid size-36 place-items-center rounded-2xl bg-blue-50"><Illustration className="h-28" /></div>
            <dl className="grid grid-cols-3 gap-3 text-center sm:text-left">
              <div><dt className="text-xs font-medium text-ink-muted">Starting bid</dt><dd className="tabular font-display text-lg font-bold">{formatEtb(lot.start)}</dd></div>
              <div><dt className="text-xs font-medium text-ink-muted">Fee to join</dt><dd className="tabular font-display text-lg font-bold">{formatEtb(lot.fee)}</dd></div>
              <div><dt className="text-xs font-medium text-ink-muted">Goal</dt><dd className="tabular font-display text-lg font-bold">{lot.goal} people</dd></div>
            </dl>
          </div>

          <div className="mt-8">
            <div className="flex items-end justify-between gap-4">
              <label htmlFor={sliderId} className="text-sm font-semibold">People registered</label>
              <p className="display-wide tabular font-display text-5xl font-extrabold leading-none" aria-live="polite">{count}</p>
            </div>

            <div className="relative mt-4 pt-6">
              <div className="absolute top-0 -translate-x-1/2 text-xs font-bold text-blue-700" style={{ left: `${goalPct}%` }}>Goal</div>
              <div className="relative h-4 overflow-hidden rounded-full bg-blue-100">
                <div className={cn('h-full rounded-full transition-[width,background-color] duration-150', reached ? 'bg-leaf-500' : 'bg-blue-600')} style={{ width: `${fillPct}%` }} />
              </div>
              <span aria-hidden className="absolute bottom-0 h-6 w-0.5 -translate-x-1/2 bg-indigo-ink" style={{ left: `${goalPct}%` }} />
            </div>

            <input
              id={sliderId}
              type="range"
              min={0}
              max={max}
              step={1}
              value={count}
              onChange={(e) => setRegistered(Number(e.target.value))}
              aria-valuetext={`${count} of ${lot.goal} people needed`}
              className="mt-3 h-8 w-full cursor-pointer accent-blue-600"
            />
          </div>

          <div
            className={cn('mt-4 flex items-start gap-3.5 rounded-2xl p-4', reached ? 'bg-leaf-50 text-leaf-700' : 'bg-coral-50 text-coral-700')}
            aria-live="polite"
          >
            {reached ? <CircleCheck className="mt-0.5 size-6 shrink-0" aria-hidden /> : <RotateCcw className="mt-0.5 size-6 shrink-0" aria-hidden />}
            <div>
              <p className="text-lg font-bold">{reached ? 'Goal reached: bidding opens' : `${lot.goal - count} more ${lot.goal - count === 1 ? 'person' : 'people'} needed`}</p>
              <p className="mt-0.5 text-[0.95rem]">
                {reached
                  ? `${count} people are registered, so the ${lot.name.toLowerCase()} goes to auction. The highest bid wins.`
                  : count === 0
                    ? 'Nobody has registered yet, so there is nothing to refund.'
                    : `If registration closed now, the auction would be cancelled and all ${formatEtb(collected)} would be refunded.`}
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
