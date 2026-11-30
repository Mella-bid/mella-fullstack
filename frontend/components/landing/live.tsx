import { ArrowRight } from 'lucide-react';
import Link from 'next/link';
import type { PublicAuction } from '@/types/admin';
import { LiveBoard } from './live-board';

export function Live({ lots, nextUp }: { lots: PublicAuction[]; nextUp: PublicAuction | null }) {
  return (
    <section id="live" aria-labelledby="live-title" className="relative overflow-hidden bg-night text-white">
      <div className="mx-auto max-w-7xl px-5 py-20 sm:px-8 lg:py-28">
        <div className="mb-10 flex flex-wrap items-end justify-between gap-6">
          <div>
            <p className="inline-flex items-center gap-2.5 text-[0.78rem] font-bold uppercase tracking-[0.22em] text-coral-500">
              <span className="size-2.5 rounded-full bg-coral-500 animate-pulse-dot" aria-hidden />Live auctions
            </p>
            <h2 id="live-title" className="mt-2 font-display text-[clamp(2.2rem,5vw,3.8rem)] font-black uppercase leading-none display-wide">On the block</h2>
            <p className="mt-4 max-w-xl text-white/65">Bids land in real time and every bid is on the public record. The highest valid bid when the clock runs out takes the lot.</p>
          </div>
          <Link href="/auctions" className="group inline-flex items-center gap-2 font-bold text-marigold-300 underline decoration-2 underline-offset-4">Live &amp; upcoming <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" aria-hidden /></Link>
        </div>
        <LiveBoard initial={lots} nextUp={nextUp} />
      </div>
    </section>
  );
}
