import { useTranslations } from 'next-intl';
import { Countdown } from '@/components/landing/countdown';
import type { AuctionClock } from '@/lib/marketplace';

/**
 * The two halves of an auction's clock, so every place shows the same thing:
 * "Ends in 03:12:08", "Opens in 2d 04h 15m", "Opens after 3 more registrations", "Opens any moment".
 */
export function ClockLabel({ clock }: { clock: AuctionClock }) {
  const t = useTranslations('market.clock');
  return <>{t(clock.label === 'waiting' && clock.needed === 0 ? 'soon' : clock.label)}</>;
}

export function ClockValue({ clock }: { clock: AuctionClock }) {
  const t = useTranslations('market');
  if (clock.label !== 'waiting') return <Countdown to={clock.to} endedLabel={t('now')} />;
  return <>{clock.needed > 0 ? t('clock.needed', { count: clock.needed }) : t('clock.anyMoment')}</>;
}
