import type { Metadata } from 'next';
import { Categories } from '@/components/landing/categories';
import { Featured } from '@/components/landing/featured';
import { FinalCta } from '@/components/landing/final-cta';
import { Hero } from '@/components/landing/hero';
import { HowItWorks } from '@/components/landing/how-it-works';
import { Live } from '@/components/landing/live';
import { Promo } from '@/components/landing/promo';
import { WhyMella } from '@/components/landing/why-mella';
import { landingData } from '@/lib/landing-data';

export const metadata: Metadata = {
  title: { absolute: 'Mella – Bid. Win. Enjoy. | Online auctions in Ethiopia' },
  description: 'Mella is Ethiopia’s online auction house. Browse real lots, register with a Telebirr payment that our team verifies by hand, and bid live to win.',
};

// Rendered on request with briefly cached public data, so lots, bids and countdowns are current.
export const dynamic = 'force-dynamic';

export default async function LandingPage() {
  const d = await landingData();
  const active = [...d.live, ...d.upcoming];
  const nextUp = d.upcoming.find((a) => new Date(a.startsAt).getTime() > Date.now()) ?? null;
  return (
    <>
      <Hero lots={active} liveTotal={d.liveTotal} upcomingTotal={d.upcomingTotal} />
      <Promo lots={active} />
      <Featured lots={active} sold={d.ended} />
      <Categories categories={d.categories} />
      <Live lots={d.live} nextUp={nextUp} />
      <HowItWorks />
      <WhyMella />
      <FinalCta />
    </>
  );
}
