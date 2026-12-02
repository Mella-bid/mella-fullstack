'use client';

import { ArrowLeft, ArrowRight, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { ShareAuctionButton } from '@/components/telegram/share-auction-button';
import { buttonStyles } from '@/components/ui/button';
import { Card, CardHeader, ErrorState, Skeleton } from '@/components/ui/primitives';
import { useFetch } from '@/hooks/use-fetch';
import { usePolling } from '@/hooks/use-polling';
import { etb } from '@/lib/format';
import { auctionsService } from '@/services/auctions';
import { AuctionShowcase, BidHistory } from './auction-showcase';

export function PublicAuctionDetail({ id }: { id: string }) {
  const auction = useFetch(() => auctionsService.get(id), [id]);
  const bids = useFetch(() => auctionsService.bids(id), [id]);
  const live = auction.data?.status === 'LIVE';
  usePolling(() => { void auction.reload(); void bids.reload(); }, live ? 8000 : null);

  if (auction.loading && !auction.data) return <div className="mx-auto max-w-6xl px-5 py-10 sm:px-8"><Skeleton className="h-[28rem]" /></div>;
  if (auction.error || !auction.data) return <div className="mx-auto max-w-3xl px-5 py-16 sm:px-8"><ErrorState message={auction.error ?? 'Auction not found.'} onRetry={auction.reload} /></div>;
  const a = auction.data;
  const open = ['PUBLISHED', 'LIVE', 'PAUSED'].includes(a.status);

  return (
    <div className="mx-auto max-w-6xl px-5 py-8 sm:px-8 lg:py-12">
      <div className="mb-6 flex items-center justify-between gap-3">
        <Link href="/auctions" className="inline-flex items-center gap-1.5 text-sm font-semibold text-blue-700 hover:underline"><ArrowLeft className="size-4" aria-hidden />All auctions</Link>
        <ShareAuctionButton id={a.id} title={a.title} />
      </div>
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <AuctionShowcase a={a} />
        <aside className="space-y-6 lg:sticky lg:top-24 lg:self-start">
          <Card>
            <CardHeader title={open ? 'Join this auction' : 'Registration closed'} />
            <div className="space-y-4 p-5 sm:p-6">
              <ol className="space-y-3 text-sm text-ink-soft">
                {[
                  'Create a free Mella account (or sign in).',
                  `Pay the ${etb(a.registrationFee)} fee through Telebirr and submit the transaction number. That registers you.`,
                  a.requireEligibilityReview ? 'Our team verifies the transfer and confirms your eligibility for this lot.' : 'Once our finance team verifies the transfer, you can bid.',
                  'Bid when bidding opens. If the goal is missed, your fee is refunded.',
                ].map((s, i) => (
                  <li key={s} className="flex gap-3"><span className="grid size-6 shrink-0 place-items-center rounded-full bg-blue-100 text-xs font-bold text-blue-800">{i + 1}</span>{s}</li>
                ))}
              </ol>
              {open && <Link href={`/dashboard/auctions/${a.id}`} className={buttonStyles('primary', 'lg', 'w-full')}>Register to bid<ArrowRight className="size-4" aria-hidden /></Link>}
              <p className="flex items-start gap-2 text-xs text-ink-muted"><ShieldCheck className="mt-0.5 size-4 shrink-0 text-leaf-500" aria-hidden />Mella never asks for your Telebirr PIN. Only pay to the official number shown after you register.</p>
            </div>
          </Card>
          <Card>
            <CardHeader title="Bidding history" description="Bidders are shown by number, never by name." />
            {bids.data ? <BidHistory bids={bids.data} /> : <div className="p-5"><Skeleton className="h-24" /></div>}
          </Card>
        </aside>
      </div>
    </div>
  );
}
