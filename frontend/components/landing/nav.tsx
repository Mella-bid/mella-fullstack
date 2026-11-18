'use client';

import { Menu, X } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Logo } from '@/components/brand/logo';
import { buttonStyles } from '@/components/ui/button';

const LINKS = [
  { href: '/auctions', label: 'Auctions' },
  { href: '/#how', label: 'How it works' },
  { href: '/#goal', label: 'Try the numbers' },
  { href: '/#why', label: 'Why Mella' },
  { href: '/#faq', label: 'FAQ' },
];

export function SiteNav() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = ''; };
  }, [open]);

  return (
    <header className="sticky top-0 z-50 border-b border-line bg-paper">
      <nav aria-label="Main" className="mx-auto flex h-[4.25rem] max-w-7xl items-center justify-between gap-6 px-5 sm:px-8">
        <Logo />
        <ul className="hidden items-center gap-1 lg:flex">
          {LINKS.map((l) => (
            <li key={l.href}>
              <Link href={l.href} className="rounded-lg px-3.5 py-2 text-[0.95rem] font-medium text-ink-soft transition-colors hover:bg-paper-deep hover:text-indigo-ink">{l.label}</Link>
            </li>
          ))}
        </ul>
        <div className="hidden items-center gap-2 lg:flex">
          <Link href="/login" className={buttonStyles('ghost', 'md')}>Sign in</Link>
          <Link href="/register" className={buttonStyles('primary', 'md')}>Create account</Link>
        </div>
        <button
          type="button"
          className="grid size-11 place-items-center rounded-xl border border-line-strong bg-white lg:hidden"
          aria-expanded={open}
          aria-controls="mobile-menu"
          aria-label={open ? 'Close menu' : 'Open menu'}
          onClick={() => setOpen((o) => !o)}
        >
          {open ? <X className="size-5" aria-hidden /> : <Menu className="size-5" aria-hidden />}
        </button>
      </nav>

      {open && (
        <div id="mobile-menu" className="fixed inset-x-0 bottom-0 top-[4.25rem] z-40 overflow-y-auto bg-paper px-5 pb-10 pt-6 lg:hidden">
          <ul className="divide-y divide-line border-y border-line">
            {LINKS.map((l) => (
              <li key={l.href}>
                <Link href={l.href} onClick={() => setOpen(false)} className="font-display flex items-center justify-between py-4 text-2xl font-bold">{l.label}</Link>
              </li>
            ))}
          </ul>
          <div className="mt-8 grid gap-3">
            <Link href="/register" onClick={() => setOpen(false)} className={buttonStyles('primary', 'lg', 'w-full')}>Create account</Link>
            <Link href="/login" onClick={() => setOpen(false)} className={buttonStyles('secondary', 'lg', 'w-full')}>Sign in</Link>
          </div>
        </div>
      )}
    </header>
  );
}
