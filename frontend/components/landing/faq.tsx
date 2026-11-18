import { Plus } from 'lucide-react';

const FAQS = [
  { q: 'What is the registration fee?', a: 'A small, fixed amount you pay to join one specific auction. Each auction page shows its fee before you register, so there are no surprises.' },
  { q: 'What happens if an auction doesn’t reach its goal?', a: 'It is cancelled and every registration fee is refunded in full. You only take part in auctions that have enough people to run.' },
  { q: 'How do I pay?', a: 'In birr. At launch, payments are checked by our team before your registration is confirmed. Online payment providers are planned for later.' },
  { q: 'When do the first auctions start?', a: 'Soon. Accounts are open now so you can get set up in advance. We’ll announce the first auctions in your Mella notifications.' },
  { q: 'Do I need Telegram?', a: 'No. Your Telegram username is optional. If you add it, you can also use it to sign in.' },
  { q: 'Can I change my email or phone number later?', a: 'Yes, from your account settings. Because these are sign-in details, Mella asks for your current password before changing them.' },
  { q: 'How is my account protected?', a: 'Passwords are stored as one-way hashes. Sign-ins use secure, HTTP-only cookies, repeated failed attempts pause sign-in, and you can end any signed-in device yourself.' },
];

export function Faq() {
  return (
    <section id="faq" aria-labelledby="faq-title" className="mx-auto grid max-w-7xl gap-10 px-5 py-20 sm:px-8 lg:grid-cols-[0.7fr_1.3fr] lg:gap-20 lg:py-28">
      <h2 id="faq-title" className="display-wide min-w-0 text-[2rem] font-extrabold leading-[1.08] sm:text-5xl">Questions, answered&nbsp;plainly</h2>
      <div className="min-w-0 divide-y divide-line-strong border-y border-line-strong">
        {FAQS.map((f) => (
          <details key={f.q} className="group py-1">
            <summary className="flex list-none items-center justify-between gap-6 py-4 text-left text-lg font-semibold [&::-webkit-details-marker]:hidden">
              {f.q}
              <Plus className="size-5 shrink-0 text-blue-600 transition-transform duration-200 group-open:rotate-45" aria-hidden />
            </summary>
            <p className="max-w-2xl pb-5 pr-10 text-ink-soft">{f.a}</p>
          </details>
        ))}
      </div>
    </section>
  );
}
