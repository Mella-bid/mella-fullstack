import { AccountPreview } from '@/components/landing/account-preview';
import { Faq } from '@/components/landing/faq';
import { FinalCta } from '@/components/landing/final-cta';
import { GoalExplorer } from '@/components/landing/goal-explorer';
import { Hero } from '@/components/landing/hero';
import { HowItWorks } from '@/components/landing/how-it-works';
import { Trust } from '@/components/landing/trust';
import { WhyMella } from '@/components/landing/why-mella';

export default function LandingPage() {
  return (
    <>
      <Hero />
      <HowItWorks />
      <GoalExplorer />
      <WhyMella />
      <AccountPreview />
      <Trust />
      <Faq />
      <FinalCta />
    </>
  );
}
