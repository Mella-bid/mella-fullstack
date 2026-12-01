'use client';

import { ArrowUpRight, Menu, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { Logo } from '@/components/brand/logo';
import { LanguageSwitcher } from '@/components/i18n/language-switcher';
import { Link, usePathname } from '@/i18n/navigation';
import { cn } from '@/lib/utils';

const LINKS = [
  { href: '/', label: 'home' },
  { href: '/auctions', label: 'auctions' },
  { href: '/#categories', label: 'categories' },
  { href: '/#how', label: 'how' },
  { href: '/#about', label: 'about' },
] as const;

export function SiteNav({ signedIn = false }: { signedIn?: boolean }) {
  const t = useTranslations('nav');
  const tc = useTranslations('common');
  const [open, setOpen] = useState(false);
  // Without the language prefix, so "/am/auctions" still matches "/auctions".
  const pathname = usePathname();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = ''; };
  }, [open]);

  const current = (href: string) => (href === '/' ? pathname === '/' : href === '/auctions' ? pathname.startsWith('/auctions') : false);

  return (
    <header className="sticky top-0 z-50 border-b border-white/10 bg-night text-white">
      <nav aria-label={t('main')} className="mx-auto flex h-[4.25rem] max-w-7xl items-center justify-between gap-6 px-5 sm:px-8">
        <Logo tone="light" />
        <ul className="hidden items-center gap-1 lg:flex">
          {LINKS.map((l) => (
            <li key={l.href}>
              <Link href={l.href} aria-current={current(l.href) ? 'page' : undefined}
                className={cn('relative rounded-md px-3.5 py-2 text-[0.95rem] font-medium text-white/70 transition-colors hover:text-white',
                  'after:absolute after:inset-x-3.5 after:bottom-1 after:h-px after:origin-left after:scale-x-0 after:bg-marigold-400 after:transition-transform hover:after:scale-x-100',
                  current(l.href) && 'text-white after:scale-x-100')}>
                {t(l.label)}
              </Link>
            </li>
          ))}
        </ul>
        <div className="hidden items-center gap-2 lg:flex">
          <LanguageSwitcher signedIn={signedIn} />
          <Link href="/login" className="rounded-md px-3.5 py-2 text-[0.95rem] font-semibold text-white/85 hover:text-white">{t('logIn')}</Link>
          <Link href="/register" className="inline-flex h-10 items-center gap-1.5 rounded-full bg-marigold-400 px-5 text-[0.95rem] font-bold text-night transition-colors hover:bg-marigold-300">
            {t('register')} <ArrowUpRight className="size-4" aria-hidden />
          </Link>
        </div>
        <div className="flex items-center gap-2 lg:hidden">
          <LanguageSwitcher signedIn={signedIn} />
          <button
            type="button"
            className="grid size-11 place-items-center rounded-full border border-white/20"
            aria-expanded={open}
            aria-controls="mobile-menu"
            aria-label={t(open ? 'closeMenu' : 'openMenu')}
            onClick={() => setOpen((o) => !o)}
          >
            {open ? <X className="size-5" aria-hidden /> : <Menu className="size-5" aria-hidden />}
          </button>
        </div>
      </nav>

      {open && (
        <div id="mobile-menu" className="fixed inset-x-0 bottom-0 top-[4.25rem] z-40 overflow-y-auto bg-night px-5 pb-10 pt-4 lg:hidden">
          <ul className="border-b border-white/10">
            {LINKS.map((l, i) => (
              <li key={l.href} className="border-t border-white/10">
                <Link href={l.href} onClick={() => setOpen(false)} aria-current={current(l.href) ? 'page' : undefined}
                  className="flex items-baseline justify-between py-4 font-display text-3xl font-extrabold display-wide">
                  {t(l.label)}<span className="font-sans text-xs font-semibold tabular text-white/40">0{i + 1}</span>
                </Link>
              </li>
            ))}
          </ul>
          <div className="mt-8 grid gap-3">
            <Link href="/register" onClick={() => setOpen(false)} className="grid h-13 place-items-center rounded-full bg-marigold-400 py-3.5 text-lg font-bold text-night">{t('register')}</Link>
            <Link href="/login" onClick={() => setOpen(false)} className="grid h-13 place-items-center rounded-full border border-white/25 py-3.5 text-lg font-semibold">{t('logIn')}</Link>
          </div>
          <p className="mt-10 text-sm text-white/50">{tc('tagline')}</p>
        </div>
      )}
    </header>
  );
}
