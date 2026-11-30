import { Info } from 'lucide-react';

const STEPS = [
  { title: 'Choose a lot', body: 'Browse the catalogue and open an auction. Each one shows its photos, starting price, entry fee and dates before you commit.' },
  { title: 'Register & pay', body: 'Register for the auction and pay the entry fee with Telebirr. Then submit the transaction number from your SMS receipt.' },
  { title: 'Get verified', body: 'A member of our team checks your transfer against Mella’s Telebirr statement. Once it’s verified you’re approved to bid. A few special lots get an extra eligibility review.' },
  { title: 'Bid & win', body: 'When bidding opens, raise your bid as often as you like. The highest valid bid when the clock runs out wins the lot.' },
];

export function HowItWorks() {
  return (
    <section id="how" aria-labelledby="how-title" className="bg-cream-deep text-night">
      <div className="mx-auto max-w-7xl px-5 py-20 sm:px-8 lg:py-28">
        <div className="max-w-3xl">
          <p className="text-[0.78rem] font-bold uppercase tracking-[0.22em] text-night/55">How it works</p>
          <h2 id="how-title" className="mt-2 font-display text-[clamp(2.2rem,5vw,3.8rem)] font-black uppercase leading-[0.95] display-wide">From browsing to winning in four steps</h2>
        </div>

        <ol className="mt-14 grid gap-x-8 gap-y-12 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((s, i) => (
            <li key={s.title} className="reveal relative">
              <div className="flex items-center gap-4">
                <span className="font-display text-6xl font-black leading-none text-outline text-night display-wide">{String(i + 1).padStart(2, '0')}</span>
                {i < STEPS.length - 1 && <span aria-hidden className="hidden h-0.5 flex-1 bg-[repeating-linear-gradient(90deg,var(--color-night)_0_8px,transparent_8px_14px)] opacity-40 lg:block" />}
              </div>
              <h3 className="mt-5 font-display text-2xl font-extrabold">{s.title}</h3>
              <p className="mt-2 text-night/75">{s.body}</p>
            </li>
          ))}
        </ol>

        <p className="mt-14 flex max-w-3xl items-start gap-3 border-l-4 border-marigold-500 bg-cream py-4 pl-4 pr-5 text-night/85">
          <Info className="mt-0.5 size-5 shrink-0" aria-hidden />
          <span><strong>Payments are checked by hand.</strong> Mella doesn&rsquo;t connect to Telebirr automatically: a person matches every transaction number with our statement, so verification can take a little while. You&rsquo;ll get a notification as soon as yours is done.</span>
        </p>
      </div>
    </section>
  );
}
