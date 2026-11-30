import type { Metadata } from 'next';
import { AuctionCatalogue } from '@/components/auctions/public-auctions';

export const metadata: Metadata = { title: 'Auctions', description: 'Browse Mella auctions: every lot shows its registration fee, goal, starting bid and dates.' };

export default async function AuctionsPage({ searchParams }: { searchParams: Promise<{ category?: string }> }) {
  const { category } = await searchParams;
  return (
    <div className="mx-auto max-w-7xl px-5 py-10 sm:px-8 lg:py-14">
      <h1 className="display-wide text-4xl font-extrabold leading-tight sm:text-5xl">Auctions</h1>
      <p className="mt-3 max-w-2xl text-lg text-ink-soft">Every lot shows its entry fee, starting price and dates. Register, pay the fee with Telebirr, and bid once our team has verified your payment.</p>
      <div className="mt-10"><AuctionCatalogue initialCategory={category} /></div>
    </div>
  );
}
