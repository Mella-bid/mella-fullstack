import { useTranslations } from 'next-intl';
import { Countdown } from '@/components/landing/countdown';
import type { AuctionClock } from '@/lib/marketplace';

/**
 * The two halves of an auction's clock, so every place shows the same thing:
 * "Ends in 03:12:08", "Opens in 2d 04h 15m", "Opens after 3 more registrations", "Opens any moment".
 */
/** A live lot past its closing time is being settled by the server: say so rather than "Ends in now". */
const closing = (clock: AuctionClock) => clock.label === 'ends' && new Date(clock.to).getTime() <= Date.now();

export function ClockLabel({ clock }: { clock: AuctionClock }) {
  const t = useTranslations('market.clock');
  if (closing(clock)) return <>{t('closing')}</>;
  return <>{t(clock.label === 'waiting' && clock.needed === 0 ? 'soon' : clock.label)}</>;
}

export function ClockValue({ clock }: { clock: AuctionClock }) {
  const t = useTranslations('market');
  if (clock.label === 'ends' && closing(clock)) return <>{t('clock.anyMoment')}</>;
  if (clock.label !== 'waiting') return <Countdown to={clock.to} endedLabel={t('now')} />;
  return <>{clock.needed > 0 ? t('clock.needed', { count: clock.needed }) : t('clock.anyMoment')}</>;
}
