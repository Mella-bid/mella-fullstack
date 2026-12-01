import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { AuctionCatalogue } from '@/components/auctions/public-auctions';

type Props = { searchParams: Promise<{ category?: string }> };

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('meta');
  return { title: t('auctionsTitle'), description: t('auctionsDescription') };
}

export default async function AuctionsPage({ searchParams }: Props) {
  const { category } = await searchParams;
  const t = await getTranslations('auctions');
  return (
    <div className="mx-auto max-w-7xl px-5 py-10 sm:px-8 lg:py-14">
      <h1 className="display-wide text-4xl font-extrabold leading-tight sm:text-5xl">{t('title')}</h1>
      <p className="mt-3 max-w-2xl text-lg text-ink-soft">{t('lead')}</p>
      <div className="mt-10"><AuctionCatalogue initialCategory={category} /></div>
    </div>
  );
}
