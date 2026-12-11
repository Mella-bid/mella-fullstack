'use client';

import { ArrowDown, Gavel, Loader2, Search, SlidersHorizontal, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ErrorState } from '@/components/ui/primitives';
import { errorMessage } from '@/lib/forms';
import {
  DEFAULT_MARKET_QUERY, MARKET_PHASES, MARKET_SORTS, marketApiQuery, marketSearchParams,
  type MarketQuery, type MarketSort,
} from '@/lib/marketplace';
import { cn } from '@/lib/utils';
import { auctionsService } from '@/services/auctions';
import type { Page } from '@/types';
import type { Category, PublicAuction } from '@/types/admin';
import { MarketCard, MarketCardSkeleton } from './market-card';

/**
 * The full auction catalogue: search, status, category, sort and "load more", on real API data.
 * The first page arrives with the HTML (server-rendered); every change after that is fetched here and
 * mirrored in the address bar, so any view can be shared or reloaded.
 */
export function Marketplace({ initial, initialQuery, categories, heading = 'browse', id = 'marketplace' }: {
  initial: Page<PublicAuction>;
  initialQuery: MarketQuery;
  categories: Category[];
  heading?: 'browse' | 'all';
  id?: string;
}) {
  const t = useTranslations('market');
  const [query, setQuery] = useState<MarketQuery>(initialQuery);
  const [search, setSearch] = useState(initialQuery.q);
  const [items, setItems] = useState(initial.items);
  const [total, setTotal] = useState(initial.total);
  const [page, setPage] = useState(1);
  const [state, setState] = useState<'idle' | 'loading' | 'more'>('idle');
  const [error, setError] = useState<string | null>(null);
  const request = useRef(0); // only the newest request may update the list
  const first = useRef(true);
  const [tools, setTools] = useState(initialQuery.q !== '' || initialQuery.sort !== DEFAULT_MARKET_QUERY.sort);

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
    const timer = setTimeout(() => setQuery((cur) => ({ ...cur, q })), 350);
    return () => clearTimeout(timer);
  }, [search, query.q]);

  const set = (patch: Partial<MarketQuery>) => setQuery((cur) => ({ ...cur, ...patch }));
  const filtered = query.q !== '' || query.category !== '' || query.phase !== DEFAULT_MARKET_QUERY.phase;
  const reset = () => { setSearch(''); setQuery(DEFAULT_MARKET_QUERY); };
  const remaining = Math.max(0, total - items.length);
  const busy = state === 'loading';

  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-20 bg-paper">
      <div className="mx-auto max-w-7xl px-5 py-7 sm:px-8 sm:py-12 lg:py-16">
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
          <div>
            <h2 id={`${id}-title`} className="font-display text-[clamp(1.5rem,4vw,2.8rem)] font-extrabold leading-tight">{t(heading)}</h2>
            <p className="mt-1 text-ink-soft" aria-live="polite">
              {busy ? t('updating') : total === 0 ? t('none') : t(filtered ? 'countMatch' : 'count', { count: total })}
            </p>
          </div>
          {filtered && <button type="button" onClick={reset} className="inline-flex items-center gap-1.5 text-sm font-semibold text-blue-700 hover:underline"><X className="size-4" aria-hidden />{t('clearFilters')}</button>}
        </div>

        {/* Controls: one row of chips (status, then category). Search and sort open from the first chip on phones. */}
        <div className="mt-5 space-y-3">
          <div className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5 sm:mx-0 sm:flex-wrap sm:px-0">
            <button type="button" onClick={() => setTools((o) => !o)} aria-expanded={tools} aria-controls={`${id}-tools`}
              className={cn('inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-2 text-sm font-semibold transition-colors lg:hidden',
                tools || query.q || query.sort !== DEFAULT_MARKET_QUERY.sort ? 'border-night bg-night text-white' : 'border-line-strong bg-white text-night')}>
              <Search className="size-4" aria-hidden />{t(tools ? 'hideTools' : 'tools')}
            </button>
            <div role="radiogroup" aria-label={t('status')} className="flex shrink-0 gap-2">
              {MARKET_PHASES.map((p) => {
                const on = query.phase === p;
                return (
                  <button key={p} type="button" role="radio" aria-checked={on} onClick={() => set({ phase: p })}
                    className={cn('inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-2 text-sm font-semibold transition-colors',
                      on ? 'border-night bg-night text-white' : 'border-line-strong bg-white text-ink-soft hover:text-night')}>
                    {p === 'live' && <span className={cn('size-1.5 rounded-full bg-coral-500', on && 'animate-pulse-dot')} aria-hidden />}
                    {t(`phases.${p}`)}
                  </button>
                );
              })}
            </div>
            {categories.length > 0 && (
              <div role="group" aria-label={t('filterByCategory')} className="flex shrink-0 gap-2 border-l border-line pl-2">
                {categories.map((c) => {
                  const on = query.category === c.id;
                  return (
                    <button key={c.id} type="button" aria-pressed={on} onClick={() => set({ category: on ? '' : c.id })}
                      className={cn('shrink-0 rounded-full border px-3.5 py-2 text-sm font-semibold transition-colors',
                        on ? 'border-blue-600 bg-blue-600 text-white' : 'border-line-strong bg-white text-ink-soft hover:border-blue-400 hover:text-blue-800')}>
                      {c.name}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div id={`${id}-tools`} className={cn('flex-col gap-3 rounded-[1.1rem] border border-line bg-white p-3 lg:flex lg:flex-row lg:items-center lg:p-4', tools ? 'flex' : 'hidden')}>
            <form role="search" className="relative flex-1" onSubmit={(e) => { e.preventDefault(); set({ q: search.trim() }); }}>
              <label htmlFor={`${id}-search`} className="sr-only">{t('search')}</label>
              <Search className="pointer-events-none absolute left-3.5 top-1/2 size-5 -translate-y-1/2 text-ink-muted" aria-hidden />
              <input
                id={`${id}-search`} type="search" value={search} onChange={(e) => setSearch(e.target.value)} maxLength={120}
                placeholder={t('searchPlaceholder')} autoComplete="off"
                className="h-12 w-full rounded-xl border border-line-strong bg-paper pl-11 pr-10 text-[0.95rem] focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-4 focus:ring-blue-500/15"
              />
              {search && <button type="button" onClick={() => { setSearch(''); set({ q: '' }); }} aria-label={t('clearSearch')} className="absolute right-2 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-lg text-ink-muted hover:bg-paper-deep hover:text-night"><X className="size-4" aria-hidden /></button>}
            </form>
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="size-4 shrink-0 text-ink-muted" aria-hidden />
              <label htmlFor={`${id}-sort`} className="sr-only">{t('sort')}</label>
              <select
                id={`${id}-sort`} value={query.sort} onChange={(e) => set({ sort: e.target.value as MarketSort })}
                className="h-12 w-full rounded-xl border border-line-strong bg-white px-3 text-[0.95rem] font-semibold focus:border-blue-500 focus:outline-none focus:ring-4 focus:ring-blue-500/15 lg:w-56"
              >
                {MARKET_SORTS.map((s) => <option key={s} value={s}>{t(`sorts.${s}`)}</option>)}
              </select>
            </div>
          </div>
        </div>

        {/* Results */}
        <div className="mt-5">
          {error && items.length === 0 ? (
            <ErrorState message={error} onRetry={() => load(query, 1)} />
          ) : busy && items.length === 0 ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{Array.from({ length: 8 }, (_, i) => <MarketCardSkeleton key={i} />)}</div>
          ) : items.length === 0 ? (
            <div className="grid place-items-center rounded-[1.1rem] border border-dashed border-line-strong bg-white px-6 py-14 text-center">
              <div className="grid size-14 place-items-center rounded-2xl bg-blue-50 text-blue-600"><Gavel className="size-7" aria-hidden /></div>
              <h3 className="mt-4 text-lg font-bold">{filtered && query.q ? t('noMatch', { query: query.q }) : t(`empty.${query.phase}`)}</h3>
              <p className="mt-1 max-w-md text-sm text-ink-soft">{t(filtered ? 'tryAnother' : 'announced')}</p>
              {filtered && <button type="button" onClick={reset} className="mt-5 rounded-full bg-night px-5 py-2.5 text-sm font-bold text-white hover:bg-indigo-deep">{t('showAll')}</button>}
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
                    {t('loadMore')}
                  </button>
                  <p className="text-xs text-ink-muted">{t('showing', { shown: items.length, total })}</p>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
}
