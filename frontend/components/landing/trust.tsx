import { Check, Clock } from 'lucide-react';

const COMMITMENTS = [
  { title: 'Refund first', body: 'If an auction misses its registration goal, every fee goes back. That rule is built into how each auction is set up.' },
  { title: 'People verify payments', body: 'A real person on our team checks each payment against your registration before it is confirmed.' },
  { title: 'Sign-in you can audit', body: 'See your recent account activity and every signed-in device. Anything unusual shows up in your notifications.' },
  { title: 'Honest about what’s live', body: 'We tell you what works today and what is still coming, so you never sign up for a feature that doesn’t exist yet.' },
];

const STATUS: Array<{ label: string; live: boolean }> = [
  { label: 'Accounts, profiles and photos', live: true },
  { label: 'Security: sessions, password changes, activity', live: true },
  { label: 'In-app notifications', live: true },
  { label: 'Auctions and bidding', live: true },
  { label: 'Telebirr payment verification by our team', live: true },
  { label: 'Refunds, sent by hand through Telebirr', live: true },
  { label: 'Telegram Mini App', live: false },
];

export function Trust() {
  return (
    <section aria-labelledby="trust-title" className="bg-indigo-ink text-white">
      <div className="mx-auto grid max-w-7xl gap-14 px-5 py-20 sm:px-8 lg:grid-cols-[1.1fr_0.9fr] lg:gap-20 lg:py-28">
        <div>
          <h2 id="trust-title" className="display-wide text-[2rem] font-extrabold leading-[1.08] sm:text-5xl">Built so you can check our&nbsp;work</h2>
          <dl className="mt-10 grid gap-x-10 gap-y-8 sm:grid-cols-2">
            {COMMITMENTS.map((c) => (
              <div key={c.title}>
                <dt className="text-xl font-bold text-marigold-400">{c.title}</dt>
                <dd className="mt-1.5 text-blue-100">{c.body}</dd>
              </div>
            ))}
          </dl>
        </div>

        <div className="rounded-[1.5rem] bg-indigo-deep p-6 sm:p-8">
          <h3 className="text-2xl font-bold">Where Mella stands today</h3>
          <p className="mt-1.5 text-sm text-blue-200">We&rsquo;re launching in stages. Here is the current state.</p>
          <ul className="mt-6 divide-y divide-white/10">
            {STATUS.map((s) => (
              <li key={s.label} className="flex items-center justify-between gap-4 py-3.5">
                <span className="text-[0.97rem]">{s.label}</span>
                {s.live ? (
                  <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-leaf-500/20 px-2.5 py-1 text-xs font-bold text-[#7be0aa]"><Check className="size-3.5" aria-hidden />Live</span>
                ) : (
                  <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-marigold-400/20 px-2.5 py-1 text-xs font-bold text-marigold-300"><Clock className="size-3.5" aria-hidden />Coming soon</span>
                )}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
