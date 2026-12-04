import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Marketplace } from '@/components/marketplace/marketplace';
import { marketplaceData } from '@/lib/landing-data';
import { parseMarketQuery } from '@/lib/marketplace';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('meta');
  return { title: t('auctionsTitle'), description: t('auctionsDescription') };
}

export const dynamic = 'force-dynamic';

export default async function AuctionsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = parseMarketQuery(await searchParams);
  const [d, t] = await Promise.all([marketplaceData(query), getTranslations('auctions')]);
  return (
    <>
      <div className="bg-night text-white">
        <div className="mx-auto max-w-7xl px-5 py-10 sm:px-8 lg:py-12">
          <h1 className="font-display text-4xl font-extrabold leading-tight sm:text-5xl">{t('title')}</h1>
          <p className="mt-3 max-w-2xl text-lg text-white/75">{t('lead')}</p>
        </div>
      </div>
      <Marketplace id="catalogue" heading="all" initial={d.first} initialQuery={query} categories={d.categories} />
    </>
  );
}
