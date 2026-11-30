import { ArrowUpRight } from 'lucide-react';
import Link from 'next/link';
import type { LandingData } from '@/lib/landing-data';
import { LotImage } from './lot-image';

/** What people usually bring to auction: shown, unlinked, only while no category exists yet. */
const EXAMPLES = ['Phones & tablets', 'Home appliances', 'Furniture', 'Vehicles', 'Electronics', 'Fashion'];

/**
 * Categories as an index of big type. Hovering a row on desktop shows a photo from one of its lots;
 * on small screens the photo sits inline. Every row opens the catalogue filtered to that category.
 */
export function Categories({ categories }: { categories: LandingData['categories'] }) {
  const real = categories.slice(0, 10);
  return (
    <section id="categories" aria-labelledby="categories-title" className="border-t border-night/10 bg-cream text-night">
      <div className="mx-auto grid max-w-7xl gap-10 px-5 py-20 sm:px-8 lg:grid-cols-[1fr_2fr] lg:py-28">
        <div className="lg:sticky lg:top-28 lg:self-start">
          <p className="text-[0.78rem] font-bold uppercase tracking-[0.22em] text-night/55">Browse by</p>
          <h2 id="categories-title" className="mt-2 font-display text-[clamp(2.2rem,5vw,3.8rem)] font-black uppercase leading-none display-wide">Categories</h2>
          <p className="mt-5 max-w-sm text-night/70">Know what you&rsquo;re after? Jump straight to the lots in one category.</p>
          <Link href="/auctions" className="mt-6 inline-flex items-center gap-2 font-bold underline decoration-2 underline-offset-4">Or see everything <ArrowUpRight className="size-4" aria-hidden /></Link>
        </div>

        {real.length > 0 ? (
          <ul className="border-t-2 border-night">
            {real.map((c, i) => (
              <li key={c.id} className="reveal border-b border-night/15">
                <Link href={`/auctions?category=${c.id}`} className="group relative flex items-center gap-5 py-5 sm:py-6">
                  <span className="w-8 shrink-0 font-display text-sm font-black tabular text-night/40">{String(i + 1).padStart(2, '0')}</span>
                  {c.cover && <LotImage src={c.cover} alt="" className="size-14 shrink-0 rounded-full sm:hidden" sizes="56px" />}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-display text-[clamp(1.7rem,4vw,3rem)] font-black uppercase leading-none transition-transform duration-300 display-wide group-hover:translate-x-2">{c.name}</span>
                    {c.description && <span className="mt-1.5 block truncate text-sm text-night/60">{c.description}</span>}
                  </span>
                  <span className="shrink-0 text-right text-sm font-semibold text-night/60"><span className="font-display text-2xl font-black tabular text-night">{c._count?.auctions ?? 0}</span><br />lot{(c._count?.auctions ?? 0) === 1 ? '' : 's'}</span>
                  <ArrowUpRight className="size-6 shrink-0 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" aria-hidden />
                  {c.cover && (
                    <LotImage src={c.cover} alt="" sizes="220px"
                      className="pointer-events-none absolute right-28 top-1/2 z-10 hidden aspect-[4/5] w-44 -translate-y-1/2 rotate-3 opacity-0 shadow-2xl transition-[opacity,transform] duration-300 group-hover:rotate-0 group-hover:opacity-100 lg:block" />
                  )}
                </Link>
              </li>
            ))}
            <li className="border-b border-night/15">
              <Link href="/auctions" className="group flex items-center gap-5 py-5 text-night/70 hover:text-night">
                <span className="w-8 shrink-0" aria-hidden />
                <span className="flex-1 font-display text-xl font-extrabold uppercase display-wide">All auctions</span>
                <ArrowUpRight className="size-5" aria-hidden />
              </Link>
            </li>
          </ul>
        ) : (
          <div>
            <p className="border-t-2 border-night pt-5 text-night/70">Categories appear here as the first lots are listed. These are the kinds of items we expect to auction:</p>
            <ul className="mt-6 flex flex-wrap gap-2.5" aria-label="Examples of auction categories">
              {EXAMPLES.map((e) => <li key={e} className="rounded-full border border-night/25 px-4 py-2 font-semibold text-night/75">{e}</li>)}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
}
