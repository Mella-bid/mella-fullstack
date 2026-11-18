import { Bell, History, LayoutDashboard, Settings, ShieldCheck } from 'lucide-react';
import { Logo } from '@/components/brand/logo';

const FEATURES = [
  { title: 'Your profile and photo', body: 'Keep your name, phone, email and Telegram username up to date. Changing a sign-in detail asks for your password first.' },
  { title: 'Every device, in one list', body: 'See where you’re signed in and end any session, or all the others at once.' },
  { title: 'Notifications that matter', body: 'Account and security updates land in your inbox inside Mella, with unread counts.' },
];

export function AccountPreview() {
  return (
    <section aria-labelledby="account-title" className="border-y border-line bg-white">
      <div className="mx-auto grid max-w-7xl items-center gap-14 px-5 py-20 sm:px-8 lg:grid-cols-[0.9fr_1.1fr] lg:gap-20 lg:py-28">
        <div>
          <h2 id="account-title" className="display-wide text-[2rem] font-extrabold leading-[1.08] sm:text-5xl">Your account, in&nbsp;your hands</h2>
          <p className="mt-5 max-w-md text-lg text-ink-soft">Create an account today and set everything up, so you&rsquo;re ready the moment the first auction opens.</p>
          <ul className="mt-9 space-y-6">
            {FEATURES.map((f) => (
              <li key={f.title} className="border-l-4 border-marigold-400 pl-5">
                <h3 className="text-lg font-bold">{f.title}</h3>
                <p className="mt-1 text-ink-soft">{f.body}</p>
              </li>
            ))}
          </ul>
        </div>

        <figure aria-label="Preview of the Mella customer dashboard" className="relative">
          <div aria-hidden className="overflow-hidden rounded-[1.4rem] border border-line-strong bg-paper shadow-[var(--shadow-pop)]">
            <div className="flex items-center gap-1.5 border-b border-line bg-white px-4 py-3">
              <span className="size-2.5 rounded-full bg-coral-500/70" /><span className="size-2.5 rounded-full bg-marigold-400" /><span className="size-2.5 rounded-full bg-leaf-500/70" />
            </div>
            <div className="grid grid-cols-[9.5rem_1fr] sm:grid-cols-[11rem_1fr]">
              <div className="hidden border-r border-line bg-white p-4 min-[420px]:block">
                <Logo href="#" className="pointer-events-none" />
                <ul className="mt-6 space-y-1 text-sm font-medium">
                  {[[LayoutDashboard, 'Overview', true], [Bell, 'Notifications', false], [History, 'Activity', false], [Settings, 'Settings', false]].map(([Icon, label, active]) => {
                    const I = Icon as typeof Bell;
                    return (
                      <li key={label as string} className={`flex items-center gap-2.5 rounded-lg px-3 py-2 ${active ? 'bg-blue-50 text-blue-700' : 'text-ink-soft'}`}>
                        <I className="size-4" />{label as string}
                      </li>
                    );
                  })}
                </ul>
              </div>
              <div className="col-span-2 space-y-3 p-4 sm:p-5 min-[420px]:col-span-1">
                <div className="rounded-xl bg-blue-600 p-4 text-white">
                  <p className="font-display text-xl font-bold">Welcome, Selam</p>
                  <p className="mt-0.5 text-sm text-blue-100">Your account is active.</p>
                </div>
                <div className="rounded-xl border border-line bg-white p-3.5">
                  <p className="text-sm font-bold">Where you&rsquo;re signed in</p>
                  <div className="mt-2 space-y-2 text-sm">
                    <div className="flex items-center justify-between"><span>Chrome on Windows</span><span className="rounded-full bg-leaf-50 px-2 py-0.5 text-xs font-semibold text-leaf-700">This device</span></div>
                    <div className="flex items-center justify-between text-ink-soft"><span>Safari on iOS</span><span className="text-xs font-semibold text-coral-700">Sign out</span></div>
                  </div>
                </div>
                <div className="flex items-start gap-3 rounded-xl border border-line bg-white p-3.5">
                  <ShieldCheck className="mt-0.5 size-5 shrink-0 text-leaf-500" />
                  <div className="text-sm"><p className="font-bold">Password changed</p><p className="text-ink-soft">Your password was updated and 1 other device was signed out.</p></div>
                </div>
              </div>
            </div>
          </div>
          <figcaption className="mt-3 text-center text-sm text-ink-muted">A preview of the customer dashboard, with sample content.</figcaption>
        </figure>
      </div>
    </section>
  );
}
