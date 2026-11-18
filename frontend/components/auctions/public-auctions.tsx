'use client';

import { Gavel, Search } from 'lucide-react';
import { useState } from 'react';
import { Pagination } from '@/components/dashboard/pagination';
import { Tabs } from '@/components/ui/form-controls';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/primitives';
import { useFetch } from '@/hooks/use-fetch';
import { auctionsService } from '@/services/auctions';
import { AuctionCard } from './auction-card';

type Phase = 'upcoming' | 'live' | 'ended';
const LIMIT = 12;

/** Public catalogue. `basePath` decides where a card leads (public page or the signed-in auction room). */
export function AuctionCatalogue({ basePath = '/auctions' }: { basePath?: string }) {
  const [phase, setPhase] = useState<Phase>('upcoming');
  const [page, setPage] = useState(1);
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const { data, error, loading, reload } = useFetch(() => auctionsService.list({ phase, page, limit: LIMIT, q: query }), [phase, page, query]);

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <Tabs label="Auction phase" value={phase} onChange={(v) => { setPhase(v); setPage(1); }} tabs={[{ value: 'upcoming', label: 'Open for registration' }, { value: 'live', label: 'Live now' }, { value: 'ended', label: 'Ended' }]} />
        <form onSubmit={(e) => { e.preventDefault(); setQuery(q.trim()); setPage(1); }} className="relative w-full sm:w-72" role="search">
          <label htmlFor="auction-search" className="sr-only">Search auctions</label>
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-muted" aria-hidden />
          <input id="auction-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search auctions" className="h-10 w-full rounded-[0.7rem] border border-line-strong bg-white pl-9 pr-3 text-sm focus:border-blue-500 focus:outline-none focus:ring-4 focus:ring-blue-500/15" />
        </form>
      </div>
      <div className="mt-6">
        {loading && !data ? (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-96" />)}</div>
        ) : error && !data ? <ErrorState message={error} onRetry={reload} />
          : data && data.items.length === 0 ? (
            <div className="rounded-[1.1rem] border border-line bg-white">
              <EmptyState icon={<Gavel className="size-7" aria-hidden />} title={phase === 'live' ? 'Nothing is live right now' : phase === 'ended' ? 'No finished auctions yet' : 'No auctions are open yet'}>
                New auctions are announced here first. Each one shows its fee, goal and dates before you register.
              </EmptyState>
            </div>
          ) : (
            <>
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{data?.items.map((a) => <AuctionCard key={a.id} a={a} href={`${basePath}/${a.id}`} />)}</div>
              {data && <div className="mt-6 overflow-hidden rounded-xl border border-line bg-white"><Pagination page={page} limit={LIMIT} total={data.total} onPage={setPage} /></div>}
            </>
          )}
      </div>
    </div>
  );
}
