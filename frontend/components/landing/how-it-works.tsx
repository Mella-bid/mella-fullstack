import { RotateCcw } from 'lucide-react';

const STEPS = [
  { title: 'Pick an auction', body: 'Every lot shows its starting bid, a small fixed registration fee and the minimum number of registrations it needs.' },
  { title: 'Register for the lot', body: 'Pay the registration fee in birr. Our team checks your payment and confirms your place in the auction.' },
  { title: 'The goal decides', body: 'When registrations reach the minimum, bidding opens. If they don’t, the auction is cancelled instead.' },
  { title: 'Bid, win, enjoy', body: 'The highest bid wins, and the winner pays the winning bid. Everyone is told the result right away.' },
];

export function HowItWorks() {
  return (
    <section id="how" aria-labelledby="how-title" className="border-y border-line bg-white">
      <div className="mx-auto grid max-w-7xl gap-12 px-5 py-20 sm:px-8 lg:grid-cols-[0.8fr_1.2fr] lg:gap-20 lg:py-28">
        <div className="lg:sticky lg:top-28 lg:self-start">
          <h2 id="how-title" className="display-wide text-[2rem] font-extrabold leading-[1.08] sm:text-5xl">How an auction runs on&nbsp;Mella</h2>
          <p className="mt-5 max-w-md text-lg text-ink-soft">
            Four steps, one rule that protects you: an auction only goes ahead if enough people join. Otherwise nobody pays for nothing.
          </p>
          <div className="mt-8 flex max-w-md items-start gap-3.5 rounded-2xl bg-coral-50 p-4 text-[0.95rem] text-coral-700">
            <RotateCcw className="mt-0.5 size-5 shrink-0" aria-hidden />
            <p><strong className="font-bold">Goal missed?</strong> The auction is cancelled and every registration fee is refunded in full.</p>
          </div>
        </div>

        <ol className="relative">
          <span aria-hidden className="absolute bottom-6 left-[1.6rem] top-6 w-0.5 bg-line-strong" />
          {STEPS.map((s, i) => (
            <li key={s.title} className="relative flex gap-5 pb-10 last:pb-0 sm:gap-7">
              <span className="display-wide relative z-10 grid size-[3.25rem] shrink-0 place-items-center rounded-2xl border-2 border-indigo-ink bg-marigold-400 font-display text-xl font-extrabold">
                {i + 1}
              </span>
              <div className="pt-1.5">
                <h3 className="text-2xl font-bold">{s.title}</h3>
                <p className="mt-1.5 max-w-lg text-[1.05rem] text-ink-soft">{s.body}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
