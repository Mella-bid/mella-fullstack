'use client';

import { LotImage } from '@/components/ui/lot-image';
import { ArrowDown, ArrowRight, ChevronLeft, ChevronRight, ShieldCheck } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ClockLabel, ClockValue } from './clock';
import { etb } from '@/lib/format';
import { countdownOf, priceOf } from '@/lib/marketplace';
import { cn } from '@/lib/utils';
import type { PublicAuction } from '@/types/admin';

const ROTATE_MS = 7000;

function Stats({ liveTotal, openTotal, className = 'mt-8' }: { liveTotal: number; openTotal: number; className?: string }) {
  const t = useTranslations('hero');
  return (
    <dl className={cn(className, 'flex flex-wrap gap-x-8 gap-y-3 text-sm')}>
      <div className="flex items-center gap-2"><span className="size-2 rounded-full bg-coral-500 animate-pulse-dot" aria-hidden /><dt className="text-white/60">{t('liveNow')}</dt><dd className="font-display text-lg font-extrabold tabular">{liveTotal}</dd></div>
      <div className="flex items-center gap-2"><dt className="text-white/60">{t('openForRegistration')}</dt><dd className="font-display text-lg font-extrabold tabular">{openTotal}</dd></div>
      <div className="flex items-center gap-2 text-white/70"><ShieldCheck className="size-4 text-marigold-400" aria-hidden />{t('checked')}</div>
    </dl>
  );
}

/** Shown when there is nothing to feature yet: Mella itself, never invented lots. */
function BrandBanner({ liveTotal, openTotal }: { liveTotal: number; openTotal: number }) {
  const t = useTranslations('hero');
  return (
    <div className="max-w-3xl py-6">
      <p className="text-[0.78rem] font-bold uppercase tracking-[0.22em] text-marigold-300">{t('eyebrow')}</p>
      <h1 className="mt-4 font-display text-[clamp(2.6rem,7vw,5rem)] font-black leading-[0.95]">{t.rich('slogan', { em: (c) => <span className="text-marigold-400">{c}</span> })}</h1>
      <p className="mt-5 max-w-xl text-lg text-white/75">{t('lead')}</p>
      <div className="mt-8 flex flex-wrap gap-3">
        <a href="#marketplace" className="inline-flex h-12 items-center gap-2 rounded-full bg-marigold-400 px-6 font-bold text-night hover:bg-marigold-300">{t('browse')}<ArrowDown className="size-4" aria-hidden /></a>
        <Link href="/register" className="inline-flex h-12 items-center rounded-full border border-white/30 px-6 font-semibold hover:bg-white/10">{t('create')}</Link>
      </div>
      <Stats liveTotal={liveTotal} openTotal={openTotal} />
    </div>
  );
}

/**
 * The promotional banner at the top of the home page: a slideshow of highlighted real auctions
 * (live first, then the next to open). Rotates by itself, pauses on hover, focus or a hidden tab, and
 * stays still for people who prefer reduced motion.
 */
export function HeroBanner({ lots, liveTotal, openTotal }: { lots: PublicAuction[]; liveTotal: number; openTotal: number }) {
  const t = useTranslations('hero');
  const tm = useTranslations('market');
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [reduced, setReduced] = useState(false);
  const region = useRef<HTMLDivElement>(null);
  const count = lots.length;

  const go = useCallback((i: number) => setIndex(((i % count) + count) % count), [count]);

  useEffect(() => {
    const m = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReduced(m.matches);
    const on = () => setReduced(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);

  useEffect(() => {
    if (count < 2 || paused || reduced) return;
    const timer = setInterval(() => { if (!document.hidden) setIndex((i) => (i + 1) % count); }, ROTATE_MS);
    return () => clearInterval(timer);
  }, [count, paused, reduced]);

  if (count === 0) {
    return (
      <section className="relative isolate overflow-hidden bg-night text-white">
        <div className="mx-auto max-w-7xl px-5 py-14 sm:px-8 lg:py-20"><BrandBanner liveTotal={liveTotal} openTotal={openTotal} /></div>
      </section>
    );
  }

  const a = lots[index];
  const price = priceOf(a);
  const clock = countdownOf(a);
  const live = a.status === 'LIVE';

  return (
    <section aria-roledescription="carousel" aria-label={t('featured')} className="relative isolate overflow-hidden bg-night text-white">
      {/* Soft colour from the current photo, behind everything. */}
      {a.coverImageUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img key={`bg-${a.id}`} src={a.coverImageUrl} alt="" aria-hidden className="absolute inset-0 -z-10 size-full scale-110 object-cover opacity-20 blur-3xl" />
      )}
      <div aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-r from-night via-night/90 to-night/60" />

      <div
        ref={region}
        className="mx-auto max-w-7xl px-5 pb-6 pt-5 sm:px-8 sm:pb-10 sm:pt-8 lg:pb-12 lg:pt-12"
        onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}
        onFocusCapture={() => setPaused(true)} onBlurCapture={(e) => { if (!region.current?.contains(e.relatedTarget as Node)) setPaused(false); }}
      >
        <div key={a.id} role="group" aria-roledescription="slide" aria-label={t('slide', { n: index + 1, total: count, title: a.title })}
          className="grid items-center gap-4 animate-rise sm:gap-8 lg:grid-cols-[1fr_1.05fr] lg:gap-12">
          <div className="order-2 lg:order-1">
            <p className="flex flex-wrap items-center gap-2 text-[0.78rem] font-bold uppercase tracking-[0.2em]">
              {live
                ? <span className="inline-flex items-center gap-1.5 rounded-full bg-coral-500 px-2.5 py-1 text-white"><span className="size-1.5 rounded-full bg-white animate-pulse-dot" aria-hidden />{t('liveNow')}</span>
                : <span className="text-marigold-300">{t('openForRegistration')}</span>}
              {a.category && <span className="text-white/50">{a.category.name}</span>}
            </p>
            <h1 className="mt-2 line-clamp-2 font-display text-[clamp(1.4rem,5.2vw,3.9rem)] font-black leading-[1.05] sm:mt-4">
              <Link href={`/auctions/${a.id}`} className="hover:underline decoration-marigold-400 decoration-4 underline-offset-8">{a.title}</Link>
            </h1>
            <div className="hidden sm:block"><p className="mt-4 line-clamp-2 max-w-xl text-lg text-white/75">{a.summary}</p></div>

            <dl className="mt-4 grid max-w-lg grid-cols-2 gap-3 rounded-2xl border border-white/15 bg-white/5 p-3 backdrop-blur sm:mt-7 sm:gap-4 sm:p-4">
              <div><dt className="text-xs font-semibold uppercase tracking-wider text-white/55">{tm(`price.${price.label}`)}</dt><dd className="mt-0.5 whitespace-nowrap font-display text-xl font-extrabold tabular sm:text-3xl">{etb(price.amount)}</dd></div>
              {clock && <div><dt className="text-xs font-semibold uppercase tracking-wider text-white/55"><ClockLabel clock={clock} /></dt><dd className={cn('mt-0.5 font-display font-extrabold tabular', clock.label === 'waiting' ? 'text-lg sm:text-xl' : 'whitespace-nowrap text-xl sm:text-3xl')}><ClockValue clock={clock} /></dd></div>}
              <div className="col-span-2 hidden border-t border-white/10 pt-3 text-sm text-white/65 sm:block">
                {Number(a.registrationFee) > 0 ? tm.rich('entryFee', { amount: etb(a.registrationFee), b: (c) => c }) : tm('freeEntry')}
                {a.bidCount > 0 && ` · ${tm('bids', { count: a.bidCount })}`}
                {a.location && ` · ${a.location}`}
              </div>
            </dl>

            <div className="mt-4 flex flex-wrap gap-3 sm:mt-7">
              <Link href={`/auctions/${a.id}`} className="inline-flex h-12 flex-1 items-center justify-center gap-2 rounded-full bg-marigold-400 px-6 font-bold text-night hover:bg-marigold-300 sm:flex-none">
                {t(live ? 'bidNow' : 'register')}<ArrowRight className="size-4" aria-hidden />
              </Link>
              <a href="#marketplace" className="hidden h-12 items-center gap-2 rounded-full border border-white/30 px-6 font-semibold hover:bg-white/10 sm:inline-flex">{t('browseAll')}<ArrowDown className="size-4" aria-hidden /></a>
            </div>
          </div>

          <Link href={`/auctions/${a.id}`} tabIndex={-1} aria-hidden className="order-1 block overflow-hidden rounded-[1.4rem] border border-white/10 bg-night-soft shadow-[0_40px_80px_-30px_rgb(0_0_0/0.7)] lg:order-2">
            <span className="block aspect-[16/7] sm:aspect-[4/3]"><LotImage src={a.coverImageUrl} fetchPriority={index === 0 ? 'high' : 'auto'} decoding="async" className="size-full object-cover" fallbackClassName="bg-night-soft bg-none text-white/30" iconClassName="size-12" /></span>
          </Link>
        </div>

        {count > 1 && (
          <div className="mt-3 flex items-center justify-center gap-4 sm:mt-8 sm:justify-between">
            <div className="flex items-center gap-2" role="group" aria-label={t('choose')}>
              {lots.map((l, i) => (
                <button key={l.id} type="button" onClick={() => go(i)} aria-label={t('show', { title: l.title })} aria-current={i === index ? 'true' : undefined}
                  className={cn('h-2 rounded-full transition-all', i === index ? 'w-8 bg-marigold-400' : 'w-2 bg-white/35 hover:bg-white/60')} />
              ))}
            </div>
            <div className="hidden gap-2 sm:flex">
              <button type="button" onClick={() => go(index - 1)} aria-label={t('previous')} className="grid size-10 sm:size-11 place-items-center rounded-full border border-white/25 hover:bg-white/10"><ChevronLeft className="size-5" aria-hidden /></button>
              <button type="button" onClick={() => go(index + 1)} aria-label={t('next')} className="grid size-10 sm:size-11 place-items-center rounded-full border border-white/25 hover:bg-white/10"><ChevronRight className="size-5" aria-hidden /></button>
            </div>
          </div>
        )}
        <div className="hidden sm:block"><Stats liveTotal={liveTotal} openTotal={openTotal} className="mt-6 border-t border-white/10 pt-5" /></div>
      </div>
    </section>
  );
}
