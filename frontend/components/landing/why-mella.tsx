const REASONS = [
  { title: 'Transparent bidding', body: 'Every bid is recorded and can’t be edited. The bid history of each lot is public, with bidders shown by number, not by name.' },
  { title: 'Secure accounts', body: 'Strongly protected passwords, sessions you can see and sign out from any device, and a confirmation step for sensitive changes.' },
  { title: 'Fair participation', body: 'Everyone pays the same entry fee and follows the same rules. Mella staff accounts can never register or bid.' },
  { title: 'Convenient access', body: 'Browse, register and bid from your phone or computer, wherever you are. Pay with Telebirr, which you already use.' },
  { title: 'Clear payment checks', body: 'Follow your payment from submitted to verified in your account. A person checks each transfer and tells you if anything is missing.' },
];

export function WhyMella() {
  return (
    <section id="about" aria-labelledby="about-title" className="bg-paper text-night">
      <div className="mx-auto grid max-w-7xl gap-12 px-5 py-20 sm:px-8 lg:grid-cols-[1fr_1.3fr] lg:py-28">
        <div className="lg:sticky lg:top-28 lg:self-start">
          <p className="text-[0.78rem] font-bold uppercase tracking-[0.22em] text-night/55">Why Mella</p>
          <h2 id="about-title" className="mt-2 font-display text-[clamp(2.2rem,5vw,3.8rem)] font-black uppercase leading-[0.95] display-wide">An auction house you can check</h2>
          <p className="mt-6 max-w-md text-lg text-night/70">Mella is an online auction platform built for Ethiopia: open bidding, real verification by real people, and rules that are the same for everyone.</p>
        </div>
        <dl className="border-t-2 border-night">
          {REASONS.map((r, i) => (
            <div key={r.title} className="reveal grid gap-2 border-b border-night/15 py-7 sm:grid-cols-[3rem_14rem_1fr] sm:gap-6">
              <span aria-hidden className="font-display text-sm font-black tabular text-blue-600">{String(i + 1).padStart(2, '0')}</span>
              <dt className="font-display text-xl font-extrabold leading-tight">{r.title}</dt>
              <dd className="text-night/75">{r.body}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
