import { ArrowRight, ShieldCheck } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { etb } from '@/lib/format';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils';
import type { PublicAuction } from '@/types/admin';
import { Countdown } from './countdown';
import { Smartphone } from './illustrations';
import { LotImage } from './lot-image';

/** A bidder's paddle: the sale-room gesture behind "Bid." */
function Paddle({ number, className }: { number: string; className?: string }) {
  return (
    <svg viewBox="0 0 120 200" className={className} aria-hidden focusable="false">
      <rect x="52" y="104" width="16" height="92" rx="8" fill="#e8dcc0" />
      <rect x="52" y="104" width="16" height="22" fill="#c9b994" />
      <circle cx="60" cy="58" r="56" fill="var(--color-marigold-400)" />
      <circle cx="60" cy="58" r="46" fill="none" stroke="var(--color-night)" strokeWidth="2.5" strokeDasharray="3 5" />
      <text x="60" y="73" textAnchor="middle" fontFamily="var(--font-display)" fontWeight="800" fontSize="42" fill="var(--color-night)">{number}</text>
    </svg>
  );
}

function lotLine(a: PublicAuction) {
  if (a.status === 'LIVE') return { label: 'closesIn', to: a.endsAt } as const;
  if (a.status === 'PUBLISHED') return { label: 'opensIn', to: a.startsAt } as const;
  return null;
}

/** The lead lot as a catalogue ticket (the brand's notched-ticket motif). */
function LotTicket({ a, index, className, priority }: { a: PublicAuction; index: number; className?: string; priority?: boolean }) {
  const t = useTranslations('home.lot');
  const line = lotLine(a);
  const amount = a.currentBidAmount ?? a.startingBid;
  return (
    <Link href={`/auctions/${a.id}`} className={cn('ticket group block bg-cream text-night shadow-[0_40px_80px_-30px_rgb(0_0_0/0.7)] [--notch-y:68%]', className)}>
      <LotImage src={a.coverImageUrl} alt={a.title} priority={priority} className="aspect-[5/4]" sizes="(min-width: 1024px) 420px, 90vw" />
      <div className="flex items-start justify-between gap-4 border-b border-dashed border-night/25 px-5 pb-4 pt-3.5">
        <div className="min-w-0">
          <p className="text-[0.7rem] font-bold uppercase tracking-[0.18em] text-night/55">{t('number', { n: String(index + 1).padStart(2, '0') })}{a.category ? ` · ${a.category.name}` : ''}</p>
          <p className="mt-0.5 truncate font-display text-lg font-extrabold leading-tight group-hover:underline">{a.title}</p>
        </div>
        {a.status === 'LIVE' && <span className="mt-1 inline-flex shrink-0 items-center gap-1.5 rounded-full bg-coral-500 px-2.5 py-1 text-[0.7rem] font-bold uppercase tracking-wider text-white"><span className="size-1.5 rounded-full bg-white animate-pulse-dot" />{t('live')}</span>}
      </div>
      <dl className="grid grid-cols-2 px-5 py-3.5">
        <div><dt className="text-[0.7rem] font-semibold uppercase tracking-wider text-night/55">{t(a.currentBidAmount ? 'currentBid' : 'startingBid')}</dt><dd className="whitespace-nowrap font-display text-xl font-extrabold tabular">{etb(amount)}</dd></div>
        {line && <div className="text-right"><dt className="text-[0.7rem] font-semibold uppercase tracking-wider text-night/55">{t(line.label)}</dt><dd className="font-display text-xl font-extrabold tabular"><Countdown to={line.to} /></dd></div>}
      </dl>
    </Link>
  );
}

export function Hero({ lots, liveTotal, upcomingTotal }: { lots: PublicAuction[]; liveTotal: number; upcomingTotal: number }) {
  const t = useTranslations('home.hero');
  const [lead, second] = lots.filter((a) => a.coverImageUrl);
  return (
    <section className="relative isolate overflow-hidden bg-night text-white">
      {/* "Auction" in Amharic, as a quiet typographic texture. */}
      <p aria-hidden className="text-outline pointer-events-none absolute -bottom-[0.18em] -right-[0.05em] -z-10 select-none font-ethiopic text-[clamp(9rem,26vw,24rem)] font-black leading-none text-white/[0.06]">ጨረታ</p>

      <div className="mx-auto grid max-w-7xl items-center gap-14 px-5 pb-20 pt-12 sm:px-8 lg:min-h-[calc(100svh-4.25rem)] lg:grid-cols-[1.25fr_1fr] lg:gap-10 lg:py-16">
        <div>
          <p className="inline-flex items-center gap-3 text-[0.78rem] font-bold uppercase tracking-[0.22em] text-marigold-300 animate-rise">
            <span className="h-px w-8 bg-marigold-400" aria-hidden />{t('eyebrow')}
          </p>
          <h1 className="mt-6 font-display font-black uppercase leading-[0.86] tracking-[-0.02em]">
            <span className="block display-ultra text-[clamp(3.6rem,10.5vw,8.6rem)] animate-lift">{t('bid')}</span>
            <span className="block display-ultra text-[clamp(3.6rem,10.5vw,8.6rem)] text-marigold-400 animate-lift [animation-delay:120ms]">{t('win')}</span>
            <span className="block display-ultra text-outline text-[clamp(3.6rem,10.5vw,8.6rem)] animate-lift [animation-delay:240ms]">{t('enjoy')}</span>
          </h1>
          <p className="mt-7 max-w-[34rem] text-lg leading-relaxed text-white/75 animate-lift [animation-delay:320ms]">
            {t('lead')}
          </p>
          <div className="mt-9 flex flex-wrap items-center gap-3 animate-lift [animation-delay:400ms]">
            <Link href="/auctions" className="group inline-flex h-13 items-center gap-2 rounded-full bg-marigold-400 px-7 py-3.5 text-base font-bold text-night transition-colors hover:bg-marigold-300">
              {t('explore')} <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
            </Link>
            <Link href="/register" className="inline-flex h-13 items-center rounded-full border border-white/30 px-7 py-3.5 text-base font-semibold transition-colors hover:border-white hover:bg-white/5">
              {t('getStarted')}
            </Link>
          </div>
          <dl className="mt-12 flex flex-wrap gap-x-10 gap-y-4 border-t border-white/10 pt-6 text-sm">
            <div><dt className="text-white/50">{t('liveNow')}</dt><dd className="font-display text-2xl font-extrabold tabular">{liveTotal}</dd></div>
            <div><dt className="text-white/50">{t('openForRegistration')}</dt><dd className="font-display text-2xl font-extrabold tabular">{upcomingTotal}</dd></div>
            <div className="flex items-center gap-2.5 text-white/70"><ShieldCheck className="size-5 text-marigold-400" aria-hidden /><span>{t.rich('checkedByPerson', { br: () => <br /> })}</span></div>
          </dl>
        </div>

        <div className="relative mx-auto w-full max-w-[26rem] lg:max-w-none lg:pl-8">
          {lead ? (
            <>
              {second && <LotTicket a={second} index={1} className="absolute -right-2 top-6 hidden w-[78%] rotate-[5deg] opacity-80 sm:block" />}
              <LotTicket a={lead} index={0} priority className="relative w-[88%] -rotate-2 animate-settle" />
            </>
          ) : (
            <div className="ticket relative w-[88%] -rotate-2 bg-cream text-night animate-settle [--notch-y:68%]">
              <div className="grid aspect-[5/4] place-items-center bg-cream-deep"><Smartphone className="h-3/4" label={t('phoneIllustration')} /></div>
              <div className="border-t border-dashed border-night/25 px-5 py-4">
                <p className="text-[0.7rem] font-bold uppercase tracking-[0.18em] text-night/55">{t('nextLots')}</p>
                <p className="mt-0.5 font-display text-lg font-extrabold">{t('preparing')}</p>
                <p className="mt-1 text-sm text-night/65">{t('preparingBody')}</p>
              </div>
            </div>
          )}
          <Paddle number="07" className="absolute -top-12 right-0 z-10 w-20 origin-bottom rotate-[14deg] drop-shadow-[0_18px_24px_rgb(0_0_0/0.45)] sm:w-24 lg:right-2" />
        </div>
      </div>
    </section>
  );
}
