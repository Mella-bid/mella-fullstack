import { ArrowRight, ArrowUpRight, Gavel } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { etb } from '@/lib/format';
import type { PublicAuction } from '@/types/admin';
import { Countdown } from './countdown';
import { LotImage } from './lot-image';

const pad2 = (i: number) => String(i + 1).padStart(2, '0');

function Timing({ a, className }: { a: PublicAuction; className?: string }) {
  const t = useTranslations('home.lot');
  if (a.status === 'LIVE') return <span className={className}>{t('closesIn')} <Countdown to={a.endsAt} className="font-bold tabular" /></span>;
  if (a.status === 'PUBLISHED') return <span className={className}>{t('opensIn')} <Countdown to={a.startsAt} className="font-bold tabular" /></span>;
  return <span className={className}>{t('paused')}</span>;
}

/** Catalogue-style spread: one lead lot, the rest as numbered catalogue lines. Real lots only. */
export function Featured({ lots, sold }: { lots: PublicAuction[]; sold: PublicAuction[] }) {
  const t = useTranslations('home.featured');
  const tl = useTranslations('home.lot');
  const price = (a: PublicAuction) => ({ label: tl(a.currentBidAmount ? 'currentBid' : 'startingBid'), value: etb(a.currentBidAmount ?? a.startingBid) });
  const lotNo = (i: number) => tl('number', { n: pad2(i) });
  const [lead, ...rest] = lots;
  const recent = sold.filter((a) => a.status === 'COMPLETED' && a.winningAmount).slice(0, 3);
  return (
    <section id="featured" aria-labelledby="featured-title" className="bg-cream text-night">
      <div className="mx-auto max-w-7xl px-5 py-20 sm:px-8 lg:py-28">
        <div className="flex flex-wrap items-end justify-between gap-6 border-b-2 border-night pb-5">
          <div>
            <p className="text-[0.78rem] font-bold uppercase tracking-[0.22em] text-night/55">{t('eyebrow')}</p>
            <h2 id="featured-title" className="mt-2 font-display text-[clamp(2.2rem,5vw,3.8rem)] font-black uppercase leading-none display-wide">{t('title')}</h2>
          </div>
          <Link href="/auctions" className="group inline-flex items-center gap-2 font-bold underline decoration-2 underline-offset-4">{t('all')} <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" aria-hidden /></Link>
        </div>

        {!lead ? (
          <div className="flex flex-col items-start gap-4 py-16">
            <Gavel className="size-9 text-night/40" aria-hidden />
            <p className="max-w-xl font-display text-2xl font-extrabold">{t('emptyTitle')}</p>
            <p className="max-w-xl text-night/70">{t('emptyBody')}</p>
            <Link href="/register" className="mt-2 inline-flex items-center gap-2 rounded-full bg-night px-6 py-3 font-bold text-cream">{t('createAccount')} <ArrowRight className="size-4" aria-hidden /></Link>
          </div>
        ) : (
          <div className="grid gap-10 pt-10 lg:grid-cols-[1.15fr_1fr] lg:gap-14">
            <Link href={`/auctions/${lead.id}`} className="reveal group block">
              <LotImage src={lead.coverImageUrl} alt={lead.title} className="aspect-[4/3] lg:aspect-[5/4]" sizes="(min-width: 1024px) 640px, 100vw" />
              <div className="mt-5 flex items-start justify-between gap-6">
                <div className="min-w-0">
                  <p className="text-xs font-bold uppercase tracking-[0.18em] text-night/55">{lotNo(0)}{lead.category ? ` · ${lead.category.name}` : ''}</p>
                  <h3 className="mt-1 font-display text-3xl font-extrabold leading-tight group-hover:underline">{lead.title}</h3>
                  <p className="mt-2 line-clamp-2 max-w-lg text-night/70">{lead.summary}</p>
                </div>
                <span className="grid size-12 shrink-0 place-items-center rounded-full border-2 border-night transition-colors group-hover:bg-night group-hover:text-cream"><ArrowUpRight className="size-5" aria-hidden /><span className="sr-only">{tl('viewAuction')}</span></span>
              </div>
              <dl className="mt-5 grid grid-cols-3 border-t border-night/20 pt-4 text-sm">
                <div><dt className="text-night/55">{price(lead).label}</dt><dd className="font-display text-xl font-extrabold tabular">{price(lead).value}</dd></div>
                <div><dt className="text-night/55">{tl('bids')}</dt><dd className="font-display text-xl font-extrabold tabular">{lead.bidCount}</dd></div>
                <div><dt className="text-night/55">{tl('entryFee')}</dt><dd className="font-display text-xl font-extrabold tabular">{etb(lead.registrationFee)}</dd></div>
              </dl>
              <p className="mt-3 text-sm text-night/70"><Timing a={lead} /></p>
            </Link>

            <div className="flex flex-col">
              {rest.length > 0 ? (
                <ol className="divide-y divide-night/15 border-y border-night/15">
                  {rest.slice(0, 4).map((a, i) => (
                    <li key={a.id} className="reveal">
                      <Link href={`/auctions/${a.id}`} className="group grid grid-cols-[5.5rem_1fr_auto] items-center gap-4 py-4 sm:grid-cols-[7rem_1fr_auto]">
                        <LotImage src={a.coverImageUrl} alt="" className="aspect-square" sizes="112px" />
                        <div className="min-w-0">
                          <p className="text-[0.7rem] font-bold uppercase tracking-[0.18em] text-night/55">{lotNo(i + 1)}{a.category ? ` · ${a.category.name}` : ''}</p>
                          <h3 className="truncate font-display text-lg font-extrabold group-hover:underline">{a.title}</h3>
                          <p className="text-sm text-night/70"><span className="font-bold tabular text-night">{price(a).value}</span> · {tl('bidCount', { count: a.bidCount })}</p>
                          <p className="text-xs text-night/60"><Timing a={a} /></p>
                        </div>
                        <ArrowUpRight className="size-5 text-night/40 transition-colors group-hover:text-night" aria-hidden />
                      </Link>
                    </li>
                  ))}
                </ol>
              ) : (
                <div className="border-y border-night/15 py-8">
                  <p className="font-display text-xl font-extrabold">{t('moreTitle')}</p>
                  <p className="mt-1 text-night/70">{t('moreBody')}</p>
                </div>
              )}

              {recent.length > 0 && (
                <div className="mt-auto pt-10">
                  <p className="text-xs font-bold uppercase tracking-[0.18em] text-night/55">{t('recentlySold')}</p>
                  <ul className="mt-3 space-y-2">
                    {recent.map((a) => (
                      <li key={a.id}>
                        <Link href={`/auctions/${a.id}`} className="flex items-baseline justify-between gap-4 border-b border-dashed border-night/25 pb-2 hover:border-night">
                          <span className="truncate font-semibold">{a.title}</span>
                          <span className="shrink-0 font-display font-extrabold tabular">{etb(a.winningAmount)}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
