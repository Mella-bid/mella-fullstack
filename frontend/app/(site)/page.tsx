import type { Metadata } from 'next';
import { FinalCta } from '@/components/landing/final-cta';
import { HowItWorks } from '@/components/landing/how-it-works';
import { WhyMella } from '@/components/landing/why-mella';
import { HeroBanner } from '@/components/marketplace/hero-banner';
import { Marketplace } from '@/components/marketplace/marketplace';
import { landingData } from '@/lib/landing-data';
import { parseMarketQuery } from '@/lib/marketplace';

export const metadata: Metadata = {
  title: { absolute: 'Mella – Bid. Win. Enjoy. | Online auctions in Ethiopia' },
  description: 'Mella is Ethiopia’s online auction house. Browse real lots, register with a Telebirr payment that our team verifies by hand, and bid live to win.',
};

// Rendered on request with briefly cached public data, so lots, bids and countdowns are current.
export const dynamic = 'force-dynamic';

export default async function LandingPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = parseMarketQuery(await searchParams);
  const d = await landingData(query);
  return (
    <>
      <HeroBanner lots={d.banner} liveTotal={d.liveTotal} openTotal={d.openTotal} />
      <Marketplace initial={d.first} initialQuery={query} categories={d.categories} />
      <HowItWorks />
      <WhyMella />
      <FinalCta />
    </>
  );
}
