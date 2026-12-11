import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { FinalCta } from '@/components/landing/final-cta';
import { HowItWorks } from '@/components/landing/how-it-works';
import { WhyMella } from '@/components/landing/why-mella';
import { HeroBanner } from '@/components/marketplace/hero-banner';
import { Marketplace } from '@/components/marketplace/marketplace';
import { RecentWins } from '@/components/marketplace/recent-wins';
import { landingData } from '@/lib/landing-data';
import { parseMarketQuery } from '@/lib/marketplace';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('meta');
  return { title: { absolute: t('homeTitle') }, description: t('homeDescription') };
}

// Rendered on request with briefly cached public data, so lots, bids and countdowns are current.
export const dynamic = 'force-dynamic';

export default async function LandingPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = parseMarketQuery(await searchParams);
  const d = await landingData(query);
  return (
    <>
      <HeroBanner lots={d.banner} liveTotal={d.liveTotal} openTotal={d.openTotal} />
      <Marketplace initial={d.first} initialQuery={query} categories={d.categories} />
      <RecentWins lots={d.wins} />
      <HowItWorks />
      <WhyMella />
      <FinalCta />
    </>
  );
}
