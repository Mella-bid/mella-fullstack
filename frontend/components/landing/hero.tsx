import { BadgeCheck, Coins, UserRoundCheck } from 'lucide-react';
import Link from 'next/link';
import { buttonStyles } from '@/components/ui/button';
import { Smartphone, WashingMachine } from './illustrations';

const ASSURANCES = [
  { icon: BadgeCheck, text: 'Every fee refunded if an auction misses its goal' },
  { icon: Coins, text: 'Pay in birr, checked by our team' },
  { icon: UserRoundCheck, text: 'Free to create an account' },
];

export function Hero() {
  return (
    <section className="relative overflow-hidden" aria-labelledby="hero-title">
      <div className="mx-auto grid max-w-7xl items-center gap-12 px-5 pb-20 pt-10 sm:px-8 lg:grid-cols-[1.02fr_1fr] lg:gap-8 lg:pb-28 lg:pt-16">
        <div>
          <p className="inline-flex items-center gap-2 rounded-full border border-line-strong bg-white py-1.5 pl-2.5 pr-3.5 text-sm font-medium text-ink-soft">
            <span className="size-2 rounded-full bg-marigold-400 ring-4 ring-marigold-300/40" aria-hidden />
            Early access: accounts open now, first auctions soon
          </p>
          <h1 id="hero-title" className="display-wide mt-6 text-[2.75rem] font-extrabold leading-[1.02] sm:text-6xl lg:text-[4.1rem]">
            Win big on auctions that play fair.
          </h1>
          <p className="mt-6 max-w-xl text-lg leading-relaxed text-ink-soft">
            Mella auctions the products people in Ethiopia actually want. Pay a small, fixed registration fee, place your bids,
            and if an auction doesn&rsquo;t reach its minimum, every fee goes back to its owner.
          </p>
          <div className="mt-9 flex flex-col gap-3 sm:flex-row">
            <Link href="/register" className={buttonStyles('primary', 'lg')}>Create free account</Link>
            <Link href="/#how" className={buttonStyles('secondary', 'lg')}>See how it works</Link>
          </div>
          <ul className="mt-10 grid gap-3 text-[0.95rem] text-ink-soft">
            {ASSURANCES.map(({ icon: Icon, text }) => (
              <li key={text} className="flex items-center gap-3">
                <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-white text-blue-600 ring-1 ring-line"><Icon className="size-[1.1rem]" aria-hidden /></span>
                {text}
              </li>
            ))}
          </ul>
        </div>

        <LotStage />
      </div>
    </section>
  );
}

/** The hero's one memorable object: an example lot rendered as a notched registration ticket. */
function LotStage() {
  const registered = 142;
  const goal = 200;
  const pct = Math.round((registered / goal) * 100);

  return (
    <div className="relative mx-auto w-full max-w-[34rem] lg:max-w-none">
      <div className="relative overflow-hidden rounded-[1.75rem] bg-blue-600 px-4 pb-14 pt-12 sm:px-10 sm:pt-14">
        <span aria-hidden className="font-ethiopic pointer-events-none absolute -right-6 -top-10 select-none text-[15rem] font-black leading-none text-blue-500/70 sm:text-[19rem]">መላ</span>
        <span aria-hidden className="absolute -left-10 bottom-8 size-44 rounded-full bg-marigold-400" />

        {/* second lot peeking from behind */}
        <div aria-hidden className="absolute right-3 top-24 hidden w-44 rotate-[5deg] sm:block">
          <div className="ticket rounded-[1.1rem] bg-white p-4 pb-5 shadow-ticket" style={{ ['--notch-y' as string]: '58%', ['--notch' as string]: '10px' }}>
            <p className="font-display text-sm font-bold text-ink-soft">Lot 015</p>
            <Smartphone className="mx-auto mt-2 h-24" />
          </div>
        </div>

        <article
          aria-label="Example auction lot"
          className="relative mx-auto w-full max-w-[22rem] animate-settle motion-reduce:animate-none sm:ml-0 sm:max-w-[23rem]"
          style={{ transform: 'rotate(-2deg)' }}
        >
          <div className="ticket bg-white shadow-ticket" style={{ ['--notch-y' as string]: 'calc(100% - 2.85rem)' }}>
            <div className="px-6 pt-5">
              <div className="flex items-center justify-between">
                <p className="font-display display-wide text-lg font-extrabold">Lot 014</p>
                <span className="rounded-md bg-marigold-300/50 px-2 py-0.5 text-xs font-bold text-[#7a5200]">Example lot</span>
              </div>
              <div className="relative mx-auto mt-3 grid h-44 place-items-center">
                <span aria-hidden className="absolute size-40 rounded-full bg-blue-100" />
                <WashingMachine className="relative h-44" />
              </div>
              <h2 className="mt-3 text-[1.35rem] font-bold leading-tight">Front-load washing machine, 8&nbsp;kg</h2>
              <dl className="mt-3 grid grid-cols-2 gap-3">
                <div>
                  <dt className="text-xs font-medium text-ink-muted">Starting bid</dt>
                  <dd className="font-display tabular text-xl font-bold">2,500 ETB</dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-ink-muted">Registration fee</dt>
                  <dd className="font-display tabular text-xl font-bold">300 ETB</dd>
                </div>
              </dl>
              <div className="mt-4 pb-6">
                <div className="flex items-baseline justify-between text-sm">
                  <span className="font-semibold tabular">{registered} of {goal} registered</span>
                  <span className="text-ink-muted">{pct}%</span>
                </div>
                <div className="mt-1.5 h-3 overflow-hidden rounded-full bg-blue-100" role="progressbar" aria-valuenow={registered} aria-valuemin={0} aria-valuemax={goal} aria-label="Registrations toward the goal">
                  <div className="h-full origin-left animate-fill rounded-full bg-blue-600 motion-reduce:animate-none" style={{ width: `${pct}%` }} />
                </div>
                <p className="mt-2 text-[0.82rem] leading-snug text-ink-soft">58 more registrations and bidding opens. If the goal isn&rsquo;t reached, all fees are refunded.</p>
              </div>
            </div>
            <div className="border-t-2 border-dashed border-line-strong px-6 py-3.5">
              <p className="text-center text-xs font-medium text-ink-muted">Illustration of how a Mella lot works, not a live auction</p>
            </div>
          </div>
        </article>
      </div>
    </div>
  );
}
