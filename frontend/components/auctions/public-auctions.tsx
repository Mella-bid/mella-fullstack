'use client';

import { Gavel, Search } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Pagination } from '@/components/dashboard/pagination';
import { Tabs } from '@/components/ui/form-controls';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/primitives';
import { useFetch } from '@/hooks/use-fetch';
import { localizePath } from '@/i18n/routing';
import { cn } from '@/lib/utils';
import { auctionsService } from '@/services/auctions';
import { AuctionCard } from './auction-card';

type Phase = 'upcoming' | 'live' | 'ended';
const LIMIT = 12;

/** Public catalogue. `basePath` decides where a card leads (public page or the signed-in auction room). */
export function AuctionCatalogue({ basePath = '/auctions', initialCategory }: { basePath?: string; initialCategory?: string }) {
  const t = useTranslations('auctions');
  const locale = useLocale();
  const [phase, setPhase] = useState<Phase>('upcoming');
  const [categoryId, setCategoryId] = useState(initialCategory ?? '');
  const categories = useFetch(() => auctionsService.categories().catch(() => []));
  const [page, setPage] = useState(1);
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const { data, error, loading, reload } = useFetch(() => auctionsService.list({ phase, page, limit: LIMIT, q: query, categoryId: categoryId || undefined }), [phase, page, query, categoryId]);
  const chooseCategory = (id: string) => {
    setCategoryId(id); setPage(1);
    // Keep the filter in the address bar so it can be shared and survives a reload.
    const url = new URL(window.location.href);
    if (id) url.searchParams.set('category', id); else url.searchParams.delete('category');
    window.history.replaceState(null, '', url);
  };

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <Tabs label={t('phaseLabel')} value={phase} onChange={(v) => { setPhase(v); setPage(1); }} tabs={(['upcoming', 'live', 'ended'] as const).map((p) => ({ value: p, label: t(`phases.${p}`) }))} />
        <form onSubmit={(e) => { e.preventDefault(); setQuery(q.trim()); setPage(1); }} className="relative w-full sm:w-72" role="search">
          <label htmlFor="auction-search" className="sr-only">{t('search')}</label>
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-muted" aria-hidden />
          <input id="auction-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('search')} className="h-10 w-full rounded-[0.7rem] border border-line-strong bg-white pl-9 pr-3 text-sm focus:border-blue-500 focus:outline-none focus:ring-4 focus:ring-blue-500/15" />
        </form>
      </div>
      {!!categories.data?.length && (
        <div className="no-scrollbar -mx-5 mt-5 flex gap-2 overflow-x-auto px-5 sm:mx-0 sm:flex-wrap sm:px-0" role="group" aria-label={t('filterByCategory')}>
          {[{ id: '', name: t('allCategories') }, ...categories.data].map((c) => (
            <button key={c.id || 'all'} type="button" aria-pressed={categoryId === c.id} onClick={() => chooseCategory(c.id)}
              className={cn('shrink-0 rounded-full border px-4 py-1.5 text-sm font-semibold transition-colors', categoryId === c.id ? 'border-indigo-ink bg-indigo-ink text-white' : 'border-line-strong bg-white text-ink-soft hover:border-indigo-ink hover:text-indigo-ink')}>
              {c.name}
            </button>
          ))}
        </div>
      )}
      <div className="mt-6">
        {loading && !data ? (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-96" />)}</div>
        ) : error && !data ? <ErrorState message={error} onRetry={reload} />
          : data && data.items.length === 0 ? (
            <div className="rounded-[1.1rem] border border-line bg-white">
              <EmptyState icon={<Gavel className="size-7" aria-hidden />} title={t(phase === 'live' ? 'emptyLive' : phase === 'ended' ? 'emptyEnded' : 'emptyUpcoming')}>
                {t('emptyBody')}
              </EmptyState>
            </div>
          ) : (
            <>
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{data?.items.map((a) => <AuctionCard key={a.id} a={a} href={localizePath(`${basePath}/${a.id}`, locale)} />)}</div>
              {data && <div className="mt-6 overflow-hidden rounded-xl border border-line bg-white"><Pagination page={page} limit={LIMIT} total={data.total} onPage={setPage} /></div>}
            </>
          )}
      </div>
    </div>
  );
}
