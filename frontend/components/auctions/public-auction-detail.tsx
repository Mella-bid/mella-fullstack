'use client';

import { ArrowLeft, ArrowRight, SearchX, ShieldCheck } from 'lucide-react';
import { useTranslations } from 'next-intl';
import NextLink from 'next/link';
import { ShareAuctionButton } from '@/components/telegram/share-auction-button';
import { buttonStyles } from '@/components/ui/button';
import { Card, CardHeader, ErrorState, Skeleton } from '@/components/ui/primitives';
import { useFetch } from '@/hooks/use-fetch';
import { usePolling } from '@/hooks/use-polling';
import { Link } from '@/i18n/navigation';
import { etb } from '@/lib/format';
import { auctionsService } from '@/services/auctions';
import { AuctionAbout, AuctionShowcase, BidHistory } from './auction-showcase';

export function PublicAuctionDetail({ id }: { id: string }) {
  const t = useTranslations('auctions.detail');
  const auction = useFetch(() => auctionsService.get(id), [id]);
  const bids = useFetch(() => auctionsService.bids(id), [id]);
  const live = auction.data?.status === 'LIVE';
  usePolling(() => { void auction.reload(); void bids.reload(); }, live ? 8000 : null);

  if (auction.loading && !auction.data) return <div className="mx-auto max-w-6xl px-5 py-10 sm:px-8"><Skeleton className="h-[28rem]" /></div>;
  if (auction.notFound) {
    return (
      <div className="mx-auto max-w-xl px-5 py-20 text-center sm:px-8">
        <div className="mx-auto grid size-16 place-items-center rounded-2xl bg-blue-50 text-blue-600"><SearchX className="size-8" aria-hidden /></div>
        <h1 className="display-wide mt-5 text-2xl font-extrabold sm:text-3xl">{t('notFound')}</h1>
        <p className="mt-2 text-ink-soft">{t('notFoundBody')}</p>
        <Link href="/auctions" className={buttonStyles('primary', 'md', 'mt-6')}><ArrowLeft className="size-4" aria-hidden />{t('back')}</Link>
      </div>
    );
  }
  if (auction.error || !auction.data) return <div className="mx-auto max-w-3xl px-5 py-16 sm:px-8"><ErrorState message={auction.error ?? t('notFound')} onRetry={auction.reload} /></div>;
  const a = auction.data;
  // A lot past its closing time takes no more registrations, even if it never opened (missed goal).
  const open = ['PUBLISHED', 'LIVE', 'PAUSED'].includes(a.status) && new Date(a.endsAt).getTime() > Date.now();

  return (
    <div className="mx-auto max-w-6xl px-5 py-8 sm:px-8 lg:py-12">
      <div className="mb-6 flex items-center justify-between gap-3">
        <Link href="/auctions" className="inline-flex items-center gap-1.5 text-sm font-semibold text-blue-700 hover:underline"><ArrowLeft className="size-4" aria-hidden />{t('back')}</Link>
        <ShareAuctionButton id={a.id} title={a.title} />
      </div>
      <div className="grid gap-6 sm:gap-8 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 lg:col-start-1"><AuctionShowcase a={a} withAbout={false} /></div>
        <aside className="space-y-6 lg:sticky lg:top-24 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:self-start">
          <Card>
            <CardHeader title={t(open ? 'join' : 'registrationClosed')} />
            <div className="space-y-4 p-5 sm:p-6">
              <ol className="space-y-3 text-sm text-ink-soft">
                {[
                  t('step1'),
                  Number(a.registrationFee) > 0 ? t('step2', { fee: etb(a.registrationFee) }) : t('step2Free'),
                  t(a.requireEligibilityReview ? 'step3Review' : 'step3'),
                  t('step4'),
                ].map((s, i) => (
                  <li key={s} className="flex gap-3"><span className="grid size-6 shrink-0 place-items-center rounded-full bg-blue-100 text-xs font-bold text-blue-800">{i + 1}</span>{s}</li>
                ))}
              </ol>
              {/* The auction room is in the dashboard, which has no language prefix. */}
              {open && <NextLink href={`/dashboard/auctions/${a.id}`} className={buttonStyles('primary', 'lg', 'w-full')}>{t('registerToBid')}<ArrowRight className="size-4" aria-hidden /></NextLink>}
              <p className="flex items-start gap-2 text-xs text-ink-muted"><ShieldCheck className="mt-0.5 size-4 shrink-0 text-leaf-500" aria-hidden />{t('pinWarning')}</p>
            </div>
          </Card>
          <Card>
            <CardHeader title={t('history')} description={t('historyHint')} />
            {bids.data ? <BidHistory bids={bids.data} /> : <div className="p-5"><Skeleton className="h-24" /></div>}
          </Card>
        </aside>
        <div className="min-w-0 lg:col-start-1"><AuctionAbout a={a} /></div>
      </div>
    </div>
  );
}
