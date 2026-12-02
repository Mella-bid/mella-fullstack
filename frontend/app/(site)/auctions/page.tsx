import type { Metadata } from 'next';
import { Marketplace } from '@/components/marketplace/marketplace';
import { marketplaceData } from '@/lib/landing-data';
import { parseMarketQuery } from '@/lib/marketplace';

export const metadata: Metadata = { title: 'Auctions', description: 'Browse Mella auctions: every lot shows its registration fee, goal, starting bid and dates.' };

export const dynamic = 'force-dynamic';

export default async function AuctionsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = parseMarketQuery(await searchParams);
  const d = await marketplaceData(query);
  return (
    <>
      <div className="bg-night text-white">
        <div className="mx-auto max-w-7xl px-5 py-10 sm:px-8 lg:py-12">
          <h1 className="font-display text-4xl font-extrabold leading-tight sm:text-5xl">Auctions</h1>
          <p className="mt-3 max-w-2xl text-lg text-white/75">Every lot shows its entry fee, starting price and dates. Register, pay the fee with Telebirr, and bid once our team has verified your payment.</p>
        </div>
      </div>
      <Marketplace id="catalogue" title="All auctions" initial={d.first} initialQuery={query} categories={d.categories} />
    </>
  );
}
