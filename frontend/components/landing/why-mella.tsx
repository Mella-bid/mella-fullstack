import { Fingerprint, HandCoins, LockKeyhole, ScrollText, Ticket } from 'lucide-react';

export function WhyMella() {
  return (
    <section id="why" aria-labelledby="why-title" className="mx-auto max-w-7xl px-5 pb-20 sm:px-8 lg:pb-28">
      <h2 id="why-title" className="display-wide max-w-3xl text-[2rem] font-extrabold leading-[1.08] sm:text-5xl">Made for the way people here actually pay and sign&nbsp;in</h2>

      <div className="mt-12 grid gap-4 lg:grid-cols-6">
        <article className="relative overflow-hidden rounded-[1.5rem] bg-blue-600 p-7 text-white sm:p-9 lg:col-span-3 lg:row-span-2">
          <Ticket className="relative size-10 text-marigold-400" aria-hidden />
          <h3 className="relative mt-6 text-3xl font-bold leading-tight sm:text-4xl">Your fee comes back if the goal isn&rsquo;t met</h3>
          <p className="relative mt-4 max-w-md text-lg text-blue-100">
            You only commit to an auction that has enough people to actually run. If it falls short, it&rsquo;s cancelled and every registration fee is refunded to the person who paid it.
          </p>
          <span aria-hidden className="absolute -bottom-16 -right-12 size-56 rounded-full border-[2.5rem] border-blue-500/60" />
        </article>

        <article className="rounded-[1.5rem] bg-marigold-400 p-7 lg:col-span-3">
          <HandCoins className="size-8" aria-hidden />
          <h3 className="mt-4 text-2xl font-bold">Pay in birr, checked by people</h3>
          <p className="mt-2 max-w-md text-indigo-deep/80">No foreign cards needed. Send your payment, our team verifies it, and your place is confirmed.</p>
        </article>

        <article className="rounded-[1.5rem] border border-line bg-white p-7 lg:col-span-3 lg:flex lg:gap-5">
          <Fingerprint className="size-8 shrink-0 text-blue-600" aria-hidden />
          <div className="mt-4 lg:mt-0">
            <h3 className="text-2xl font-bold">Sign in your way</h3>
            <p className="mt-2 text-ink-soft">Use your email, your phone number or your Telegram username. Whichever you remember first.</p>
          </div>
        </article>

        <article className="rounded-[1.5rem] border border-line bg-white p-7 lg:col-span-2">
          <ScrollText className="size-8 text-blue-600" aria-hidden />
          <h3 className="mt-4 text-xl font-bold">Rules in plain language</h3>
          <p className="mt-2 text-ink-soft">Fee, goal, start price and dates sit at the top of every auction page.</p>
        </article>

        <article className="rounded-[1.5rem] bg-indigo-ink p-7 text-white lg:col-span-4">
          <LockKeyhole className="size-8 text-marigold-400" aria-hidden />
          <h3 className="mt-4 text-xl font-bold">Private by design</h3>
          <p className="mt-2 max-w-xl text-blue-100">
            Passwords are stored as one-way hashes, never as text. You can see every device that&rsquo;s signed in and end any of them. Your profile photo is visible only to you.
          </p>
        </article>
      </div>
    </section>
  );
}
