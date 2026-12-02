'use client';

import { ArrowDown, ArrowRight, ChevronLeft, ChevronRight, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Countdown } from '@/components/landing/countdown';
import { etb } from '@/lib/format';
import { countdownOf, priceOf } from '@/lib/marketplace';
import { cn } from '@/lib/utils';
import type { PublicAuction } from '@/types/admin';

const ROTATE_MS = 7000;

function Stats({ liveTotal, openTotal, className = 'mt-8' }: { liveTotal: number; openTotal: number; className?: string }) {
  return (
    <dl className={cn(className, 'flex flex-wrap gap-x-8 gap-y-3 text-sm')}>
      <div className="flex items-center gap-2"><span className="size-2 rounded-full bg-coral-500 animate-pulse-dot" aria-hidden /><dt className="text-white/60">Live now</dt><dd className="font-display text-lg font-extrabold tabular">{liveTotal}</dd></div>
      <div className="flex items-center gap-2"><dt className="text-white/60">Open for registration</dt><dd className="font-display text-lg font-extrabold tabular">{openTotal}</dd></div>
      <div className="flex items-center gap-2 text-white/70"><ShieldCheck className="size-4 text-marigold-400" aria-hidden />Every Telebirr payment checked by a person</div>
    </dl>
  );
}

/** Shown when there is nothing to feature yet: Mella itself, never invented lots. */
function BrandBanner({ liveTotal, openTotal }: { liveTotal: number; openTotal: number }) {
  return (
    <div className="max-w-3xl py-6">
      <p className="text-[0.78rem] font-bold uppercase tracking-[0.22em] text-marigold-300">Ethiopia’s online auction house</p>
      <h1 className="mt-4 font-display text-[clamp(2.6rem,7vw,5rem)] font-black leading-[0.95]">Bid. Win. <span className="text-marigold-400">Enjoy.</span></h1>
      <p className="mt-5 max-w-xl text-lg text-white/75">Real items, open bidding and a clear finish. Register for a lot, pay the fee through Telebirr, and bid once our team has checked your payment.</p>
      <div className="mt-8 flex flex-wrap gap-3">
        <a href="#marketplace" className="inline-flex h-12 items-center gap-2 rounded-full bg-marigold-400 px-6 font-bold text-night hover:bg-marigold-300">Browse auctions<ArrowDown className="size-4" aria-hidden /></a>
        <Link href="/register" className="inline-flex h-12 items-center rounded-full border border-white/30 px-6 font-semibold hover:bg-white/10">Create an account</Link>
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
    const t = setInterval(() => { if (!document.hidden) setIndex((i) => (i + 1) % count); }, ROTATE_MS);
    return () => clearInterval(t);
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
    <section aria-roledescription="carousel" aria-label="Featured auctions" className="relative isolate overflow-hidden bg-night text-white">
      {/* Soft colour from the current photo, behind everything. */}
      {a.coverImageUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img key={`bg-${a.id}`} src={a.coverImageUrl} alt="" aria-hidden className="absolute inset-0 -z-10 size-full scale-110 object-cover opacity-20 blur-3xl" />
      )}
      <div aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-r from-night via-night/90 to-night/60" />

      <div
        ref={region}
        className="mx-auto max-w-7xl px-5 pb-10 pt-8 sm:px-8 lg:pb-12 lg:pt-12"
        onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}
        onFocusCapture={() => setPaused(true)} onBlurCapture={(e) => { if (!region.current?.contains(e.relatedTarget as Node)) setPaused(false); }}
      >
        <div key={a.id} role="group" aria-roledescription="slide" aria-label={`${index + 1} of ${count}: ${a.title}`}
          className="grid items-center gap-8 animate-rise lg:grid-cols-[1fr_1.05fr] lg:gap-12">
          <div className="order-2 lg:order-1">
            <p className="flex flex-wrap items-center gap-2 text-[0.78rem] font-bold uppercase tracking-[0.2em]">
              {live
                ? <span className="inline-flex items-center gap-1.5 rounded-full bg-coral-500 px-2.5 py-1 text-white"><span className="size-1.5 rounded-full bg-white animate-pulse-dot" aria-hidden />Live now</span>
                : <span className="text-marigold-300">Opening soon</span>}
              {a.category && <span className="text-white/50">{a.category.name}</span>}
            </p>
            <h1 className="mt-4 font-display text-[clamp(2.1rem,5.2vw,3.9rem)] font-black leading-[1.02]">
              <Link href={`/auctions/${a.id}`} className="hover:underline decoration-marigold-400 decoration-4 underline-offset-8">{a.title}</Link>
            </h1>
            <p className="mt-4 line-clamp-2 max-w-xl text-lg text-white/75">{a.summary}</p>

            <dl className="mt-7 grid max-w-lg grid-cols-2 gap-4 rounded-2xl border border-white/15 bg-white/5 p-4 backdrop-blur">
              <div><dt className="text-xs font-semibold uppercase tracking-wider text-white/55">{price.label}</dt><dd className="mt-0.5 whitespace-nowrap font-display text-xl font-extrabold tabular sm:text-3xl">{etb(price.amount)}</dd></div>
              {clock && <div><dt className="text-xs font-semibold uppercase tracking-wider text-white/55">{clock.label}</dt><dd className="mt-0.5 whitespace-nowrap font-display text-xl font-extrabold tabular sm:text-3xl"><Countdown to={clock.to} endedLabel="now" /></dd></div>}
              <div className="col-span-2 border-t border-white/10 pt-3 text-sm text-white/65">
                {Number(a.registrationFee) > 0 ? `Entry fee ${etb(a.registrationFee)}` : 'Free entry'}
                {a.bidCount > 0 && ` · ${a.bidCount} bid${a.bidCount === 1 ? '' : 's'}`}
                {a.location && ` · ${a.location}`}
              </div>
            </dl>

            <div className="mt-7 flex flex-wrap gap-3">
              <Link href={`/auctions/${a.id}`} className="inline-flex h-12 items-center gap-2 rounded-full bg-marigold-400 px-6 font-bold text-night hover:bg-marigold-300">
                {live ? 'Bid now' : 'Register to bid'}<ArrowRight className="size-4" aria-hidden />
              </Link>
              <a href="#marketplace" className="inline-flex h-12 items-center gap-2 rounded-full border border-white/30 px-6 font-semibold hover:bg-white/10">Browse all auctions<ArrowDown className="size-4" aria-hidden /></a>
            </div>
          </div>

          <Link href={`/auctions/${a.id}`} tabIndex={-1} aria-hidden className="order-1 block overflow-hidden rounded-[1.4rem] border border-white/10 bg-night-soft shadow-[0_40px_80px_-30px_rgb(0_0_0/0.7)] lg:order-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={a.coverImageUrl!} alt="" fetchPriority={index === 0 ? 'high' : 'auto'} decoding="async" className="aspect-[4/3] w-full object-cover" />
          </Link>
        </div>

        {count > 1 && (
          <div className="mt-8 flex items-center justify-between gap-4">
            <div className="flex items-center gap-2" role="group" aria-label="Choose a featured auction">
              {lots.map((l, i) => (
                <button key={l.id} type="button" onClick={() => go(i)} aria-label={`Show ${l.title}`} aria-current={i === index ? 'true' : undefined}
                  className={cn('h-2 rounded-full transition-all', i === index ? 'w-8 bg-marigold-400' : 'w-2 bg-white/35 hover:bg-white/60')} />
              ))}
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={() => go(index - 1)} aria-label="Previous featured auction" className="grid size-11 place-items-center rounded-full border border-white/25 hover:bg-white/10"><ChevronLeft className="size-5" aria-hidden /></button>
              <button type="button" onClick={() => go(index + 1)} aria-label="Next featured auction" className="grid size-11 place-items-center rounded-full border border-white/25 hover:bg-white/10"><ChevronRight className="size-5" aria-hidden /></button>
            </div>
          </div>
        )}
        <Stats liveTotal={liveTotal} openTotal={openTotal} className="mt-6 border-t border-white/10 pt-5" />
      </div>
    </section>
  );
}
