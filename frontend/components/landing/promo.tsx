import { ArrowRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { etb } from '@/lib/format';
import type { PublicAuction } from '@/types/admin';

/** A loud, simple band between the hero and the catalogue. Every number on it is live data. */
export function Promo({ lots }: { lots: PublicAuction[] }) {
  const open = lots.filter((a) => a.status === 'PUBLISHED' || a.status === 'LIVE');
  const t = useTranslations('home.promo');
  const lowest = open.length ? Math.min(...open.map((a) => Number(a.currentBidAmount ?? a.startingBid))) : null;
  return (
    <section aria-labelledby="promo-title" className="relative overflow-hidden bg-marigold-400 text-night">
      <div aria-hidden className="absolute inset-x-0 top-0 h-3 bg-[repeating-linear-gradient(90deg,var(--color-night)_0_14px,transparent_14px_28px)] opacity-90" />
      <div className="mx-auto grid max-w-7xl gap-10 px-5 py-16 sm:px-8 lg:grid-cols-[1.4fr_1fr] lg:items-end lg:py-20">
        <h2 id="promo-title" className="reveal font-display font-black uppercase leading-[0.9] tracking-[-0.01em] display-wide text-[clamp(2.4rem,6vw,4.8rem)]">
          {lowest !== null
            ? t.rich('startsAt', { price: () => <span className="whitespace-nowrap underline decoration-[0.08em] underline-offset-[0.12em]">{etb(lowest)}</span> })
            : t('fallback')}
        </h2>
        <div className="reveal">
          <ul className="divide-y divide-night/20 border-y border-night/20 text-[1.05rem] font-semibold">
            <li className="flex items-baseline gap-4 py-3"><span className="font-display text-sm font-black tabular">01</span>{t('point1')}</li>
            <li className="flex items-baseline gap-4 py-3"><span className="font-display text-sm font-black tabular">02</span>{t('point2')}</li>
            <li className="flex items-baseline gap-4 py-3"><span className="font-display text-sm font-black tabular">03</span>{t('point3')}</li>
          </ul>
          <Link href="/auctions" className="group mt-6 inline-flex items-center gap-2 text-lg font-extrabold underline decoration-2 underline-offset-4 hover:decoration-4">
            {t('seeOpen')} <ArrowRight className="size-5 transition-transform group-hover:translate-x-1" aria-hidden />
          </Link>
        </div>
      </div>
    </section>
  );
}
