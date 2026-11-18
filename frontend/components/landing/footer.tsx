import Link from 'next/link';
import { Logo } from '@/components/brand/logo';
import { SUPPORT_EMAIL } from '@/lib/utils';

const COLUMNS = [
  { title: 'Explore', links: [{ href: '/#how', label: 'How it works' }, { href: '/#goal', label: 'Try the numbers' }, { href: '/#why', label: 'Why Mella' }, { href: '/#faq', label: 'FAQ' }] },
  { title: 'Account', links: [{ href: '/register', label: 'Create account' }, { href: '/login', label: 'Sign in' }, { href: '/dashboard', label: 'Dashboard' }] },
  { title: 'Legal', links: [{ href: '/terms', label: 'Terms of use' }, { href: '/privacy', label: 'Privacy policy' }] },
];

export function SiteFooter() {
  return (
    <footer className="border-t border-line bg-white">
      <div className="mx-auto max-w-7xl px-5 py-14 sm:px-8">
        <div className="grid gap-12 lg:grid-cols-[1.3fr_2fr]">
          <div>
            <Logo showTagline />
            <p className="mt-5 max-w-sm text-ink-soft">Auctions for Ethiopia with a fair door fee and a clear finish. Mella is in early access.</p>
          </div>
          <div className="grid grid-cols-2 gap-8 sm:grid-cols-4">
            {COLUMNS.map((c) => (
              <nav key={c.title} aria-label={c.title}>
                <h2 className="font-display text-base font-bold">{c.title}</h2>
                <ul className="mt-3 space-y-2.5">
                  {c.links.map((l) => (
                    <li key={l.href}><Link href={l.href} className="text-[0.95rem] text-ink-soft hover:text-blue-700 hover:underline">{l.label}</Link></li>
                  ))}
                </ul>
              </nav>
            ))}
            <nav aria-label="Contact">
              <h2 className="font-display text-base font-bold">Contact</h2>
              <ul className="mt-3 space-y-2.5">
                <li><a href={`mailto:${SUPPORT_EMAIL}`} className="break-all text-[0.95rem] text-ink-soft hover:text-blue-700 hover:underline">{SUPPORT_EMAIL}</a></li>
              </ul>
            </nav>
          </div>
        </div>
        <div className="mt-12 flex flex-col gap-2 border-t border-line pt-6 text-sm text-ink-muted sm:flex-row sm:justify-between">
          <p>&copy; {new Date().getFullYear()} Mella. All rights reserved.</p>
          <p>Prices on this site are shown in Ethiopian birr (ETB).</p>
        </div>
      </div>
    </footer>
  );
}
