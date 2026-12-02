'use client';

import { ArrowDown, Gavel, Loader2, Search, SlidersHorizontal, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ErrorState } from '@/components/ui/primitives';
import { errorMessage } from '@/lib/forms';
import {
  DEFAULT_MARKET_QUERY, MARKET_PHASES, MARKET_SORTS, marketApiQuery, marketSearchParams,
  type MarketPhase, type MarketQuery, type MarketSort,
} from '@/lib/marketplace';
import { cn } from '@/lib/utils';
import { auctionsService } from '@/services/auctions';
import type { Page } from '@/types';
import type { Category, PublicAuction } from '@/types/admin';
import { MarketCard, MarketCardSkeleton } from './market-card';

const EMPTY_TEXT: Record<MarketPhase, string> = {
  active: 'No auctions are open right now',
  live: 'Nothing is live right now',
  upcoming: 'No auctions are opening soon',
  ended: 'No finished auctions yet',
};

/**
 * The full auction catalogue: search, status, category, sort and "load more", on real API data.
 * The first page arrives with the HTML (server-rendered); every change after that is fetched here and
 * mirrored in the address bar, so any view can be shared or reloaded.
 */
export function Marketplace({ initial, initialQuery, categories, title = 'Browse auctions', id = 'marketplace' }: {
  initial: Page<PublicAuction>;
  initialQuery: MarketQuery;
  categories: Category[];
  title?: string;
  id?: string;
}) {
  const [query, setQuery] = useState<MarketQuery>(initialQuery);
  const [search, setSearch] = useState(initialQuery.q);
  const [items, setItems] = useState(initial.items);
  const [total, setTotal] = useState(initial.total);
  const [page, setPage] = useState(1);
  const [state, setState] = useState<'idle' | 'loading' | 'more'>('idle');
  const [error, setError] = useState<string | null>(null);
  const request = useRef(0); // only the newest request may update the list
  const first = useRef(true);

  const load = useCallback(async (q: MarketQuery, p: number) => {
    const n = ++request.current;
    setState(p === 1 ? 'loading' : 'more');
    setError(null);
    try {
      const res = await auctionsService.list(marketApiQuery(q, p));
      if (n !== request.current) return;
      setItems((prev) => (p === 1 ? res.items : [...prev, ...res.items.filter((a) => !prev.some((x) => x.id === a.id))]));
      setTotal(res.total);
      setPage(p);
    } catch (e) {
      if (n === request.current) setError(errorMessage(e));
    } finally {
      if (n === request.current) setState('idle');
    }
  }, []);

  // A changed view: fetch its first page and put it in the address bar (no new history entry).
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    void load(query, 1);
    const params = marketSearchParams(query).toString();
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${params ? `?${params}` : ''}${window.location.hash}`);
  }, [query, load]);

  // Search as people type (after a short pause), or at once on Enter.
  useEffect(() => {
    const q = search.trim();
    if (q === query.q) return;
    const t = setTimeout(() => setQuery((cur) => ({ ...cur, q })), 350);
    return () => clearTimeout(t);
  }, [search, query.q]);

  const set = (patch: Partial<MarketQuery>) => setQuery((cur) => ({ ...cur, ...patch }));
  const filtered = query.q !== '' || query.category !== '' || query.phase !== DEFAULT_MARKET_QUERY.phase;
  const reset = () => { setSearch(''); setQuery(DEFAULT_MARKET_QUERY); };
  const remaining = Math.max(0, total - items.length);
  const busy = state === 'loading';

  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-20 bg-paper">
      <div className="mx-auto max-w-7xl px-5 py-12 sm:px-8 lg:py-16">
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
          <div>
            <h2 id={`${id}-title`} className="font-display text-[clamp(1.9rem,4vw,2.8rem)] font-extrabold leading-tight">{title}</h2>
            <p className="mt-1 text-ink-soft" aria-live="polite">
              {busy ? 'Updating…' : total === 0 ? 'No auctions to show' : `${total} auction${total === 1 ? '' : 's'}${filtered ? ' match' : ''}`}
            </p>
          </div>
          {filtered && <button type="button" onClick={reset} className="inline-flex items-center gap-1.5 text-sm font-semibold text-blue-700 hover:underline"><X className="size-4" aria-hidden />Clear filters</button>}
        </div>

        {/* Controls */}
        <div className="mt-6 space-y-4 rounded-[1.1rem] border border-line bg-white p-3 sm:p-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
            <form role="search" className="relative flex-1" onSubmit={(e) => { e.preventDefault(); set({ q: search.trim() }); }}>
              <label htmlFor={`${id}-search`} className="sr-only">Search auctions</label>
              <Search className="pointer-events-none absolute left-3.5 top-1/2 size-5 -translate-y-1/2 text-ink-muted" aria-hidden />
              <input
                id={`${id}-search`} type="search" value={search} onChange={(e) => setSearch(e.target.value)} maxLength={120}
                placeholder="Search phones, laptops, furniture…" autoComplete="off"
                className="h-12 w-full rounded-xl border border-line-strong bg-paper pl-11 pr-10 text-[0.95rem] focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-4 focus:ring-blue-500/15"
              />
              {search && <button type="button" onClick={() => { setSearch(''); set({ q: '' }); }} aria-label="Clear search" className="absolute right-2 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-lg text-ink-muted hover:bg-paper-deep hover:text-night"><X className="size-4" aria-hidden /></button>}
            </form>
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="size-4 shrink-0 text-ink-muted" aria-hidden />
              <label htmlFor={`${id}-sort`} className="sr-only">Sort auctions</label>
              <select
                id={`${id}-sort`} value={query.sort} onChange={(e) => set({ sort: e.target.value as MarketSort })}
                className="h-12 w-full rounded-xl border border-line-strong bg-white px-3 text-[0.95rem] font-semibold focus:border-blue-500 focus:outline-none focus:ring-4 focus:ring-blue-500/15 lg:w-56"
              >
                {MARKET_SORTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
              </select>
            </div>
          </div>

          <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between xl:gap-6">
            <div role="radiogroup" aria-label="Auction status" className="no-scrollbar -mx-1 flex shrink-0 gap-1 overflow-x-auto px-1">
              {MARKET_PHASES.map((p) => {
                const on = query.phase === p.value;
                return (
                  <button key={p.value} type="button" role="radio" aria-checked={on} onClick={() => set({ phase: p.value })}
                    className={cn('inline-flex shrink-0 items-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold transition-colors',
                      on ? 'bg-night text-white' : 'text-ink-soft hover:bg-paper hover:text-night')}>
                    {p.value === 'live' && <span className={cn('size-1.5 rounded-full', on ? 'bg-coral-500 animate-pulse-dot' : 'bg-coral-500')} aria-hidden />}
                    {p.label}
                  </button>
                );
              })}
            </div>
            {categories.length > 0 && (
              <div role="group" aria-label="Filter by category" className="no-scrollbar -mx-1 flex min-w-0 gap-2 overflow-x-auto px-1">
                {[{ id: '', name: 'All categories' }, ...categories].map((c) => {
                  const on = query.category === c.id;
                  return (
                    <button key={c.id || 'all'} type="button" aria-pressed={on} onClick={() => set({ category: c.id })}
                      className={cn('shrink-0 rounded-full border px-3.5 py-1.5 text-sm font-semibold transition-colors',
                        on ? 'border-blue-600 bg-blue-600 text-white' : 'border-line-strong bg-white text-ink-soft hover:border-blue-400 hover:text-blue-800')}>
                      {c.name}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Results */}
        <div className="mt-6">
          {error && items.length === 0 ? (
            <ErrorState message={error} onRetry={() => load(query, 1)} />
          ) : busy && items.length === 0 ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{Array.from({ length: 8 }, (_, i) => <MarketCardSkeleton key={i} />)}</div>
          ) : items.length === 0 ? (
            <div className="grid place-items-center rounded-[1.1rem] border border-dashed border-line-strong bg-white px-6 py-14 text-center">
              <div className="grid size-14 place-items-center rounded-2xl bg-blue-50 text-blue-600"><Gavel className="size-7" aria-hidden /></div>
              <h3 className="mt-4 text-lg font-bold">{filtered && query.q ? `Nothing matches “${query.q}”` : EMPTY_TEXT[query.phase]}</h3>
              <p className="mt-1 max-w-md text-sm text-ink-soft">{filtered ? 'Try another search, category or status.' : 'New auctions are announced here first, with their fee, goal and dates.'}</p>
              {filtered && <button type="button" onClick={reset} className="mt-5 rounded-full bg-night px-5 py-2.5 text-sm font-bold text-white hover:bg-indigo-deep">Show all open auctions</button>}
            </div>
          ) : (
            <>
              <ul className={cn('grid gap-4 transition-opacity sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4', busy && 'opacity-50')} aria-busy={busy}>
                {items.map((a, i) => <li key={a.id} className="flex"><MarketCard a={a} priority={i < 4} /></li>)}
              </ul>
              {error && <p role="alert" className="mt-4 text-center text-sm font-semibold text-coral-700">{error}</p>}
              {remaining > 0 && (
                <div className="mt-8 flex flex-col items-center gap-2">
                  <button type="button" onClick={() => load(query, page + 1)} disabled={state !== 'idle'}
                    className="inline-flex h-12 items-center gap-2 rounded-full border border-night bg-white px-7 font-bold text-night transition-colors hover:bg-night hover:text-white disabled:opacity-60">
                    {state === 'more' ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <ArrowDown className="size-4" aria-hidden />}
                    Load more auctions
                  </button>
                  <p className="text-xs text-ink-muted">Showing {items.length} of {total}</p>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
}
