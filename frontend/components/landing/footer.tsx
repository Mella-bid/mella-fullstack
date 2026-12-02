import { Mail } from 'lucide-react';
import Link from 'next/link';
import { Logo } from '@/components/brand/logo';
import { SUPPORT_EMAIL } from '@/lib/utils';

const COLUMNS = [
  { title: 'Explore', links: [{ href: '/auctions', label: 'Auctions' }, { href: '/#marketplace', label: 'Browse auctions' }, { href: '/auctions?phase=live', label: 'Live now' }, { href: '/#how', label: 'How it works' }, { href: '/#about', label: 'About Mella' }] },
  { title: 'Account', links: [{ href: '/register', label: 'Register' }, { href: '/login', label: 'Log in' }, { href: '/dashboard', label: 'My dashboard' }] },
  { title: 'Legal', links: [{ href: '/terms', label: 'Terms and conditions' }, { href: '/privacy', label: 'Privacy policy' }] },
];

export function SiteFooter() {
  return (
    <footer className="bg-night text-white">
      <div className="mx-auto max-w-7xl px-5 pt-16 sm:px-8">
        <div className="grid gap-12 lg:grid-cols-[1.2fr_2fr]">
          <div>
            <Logo tone="light" />
            <p className="mt-6 max-w-sm text-white/60">Ethiopia&rsquo;s online auction house. Open bidding, Telebirr payments checked by people, and a fair finish for every lot.</p>
            <a href={`mailto:${SUPPORT_EMAIL}`} className="mt-6 inline-flex items-center gap-2 break-all font-semibold text-marigold-300 hover:underline">
              <Mail className="size-4 shrink-0" aria-hidden />{SUPPORT_EMAIL}
            </a>
          </div>
          <div className="grid grid-cols-2 gap-8 sm:grid-cols-3">
            {COLUMNS.map((c) => (
              <nav key={c.title} aria-label={c.title}>
                <h2 className="text-xs font-bold uppercase tracking-[0.2em] text-white/45">{c.title}</h2>
                <ul className="mt-4 space-y-2.5">
                  {c.links.map((l) => (
                    <li key={l.href}><Link href={l.href} className="text-white/80 hover:text-white hover:underline">{l.label}</Link></li>
                  ))}
                </ul>
              </nav>
            ))}
          </div>
        </div>
        <p aria-hidden className="mt-16 select-none font-display text-[clamp(3rem,13vw,10.5rem)] font-black uppercase leading-[0.8] tracking-[-0.02em] text-white/[0.07] display-ultra">Bid. Win. Enjoy.</p>
        <div className="flex flex-col gap-2 border-t border-white/10 py-6 text-sm text-white/45 sm:flex-row sm:justify-between">
          <p>&copy; {new Date().getFullYear()} Mella. All rights reserved.</p>
          <p>Prices are shown in Ethiopian birr (ETB).</p>
        </div>
      </div>
    </footer>
  );
}
