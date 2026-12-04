'use client';

import { ArrowUpRight, Bell, ChevronDown, CreditCard, Gavel, LayoutDashboard, LogOut, Menu, Settings, ShieldHalf, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import NextLink from 'next/link';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Logo } from '@/components/brand/logo';
import { LanguageSwitcher } from '@/components/i18n/language-switcher';
import { Avatar } from '@/components/ui/primitives';
import { useAuth } from '@/hooks/use-auth';
import { Link, usePathname } from '@/i18n/navigation';
import { cn, firstName } from '@/lib/utils';
import type { User } from '@/types';

const LINKS = [
  { href: '/', label: 'home' },
  { href: '/auctions', label: 'auctions' },
  { href: '/auctions?phase=live', label: 'liveNow' },
  { href: '/#how', label: 'how' },
  { href: '/#about', label: 'about' },
] as const;

/** Where a signed-in person can go from the account menu. Staff also get the admin workspace. */
function accountLinks(user: User) {
  return [
    { href: '/dashboard', label: 'dashboard', icon: LayoutDashboard },
    { href: '/dashboard/auctions', label: 'myAuctions', icon: Gavel },
    { href: '/dashboard/payments', label: 'payments', icon: CreditCard },
    { href: '/dashboard/notifications', label: 'notifications', icon: Bell },
    { href: '/dashboard/settings/profile', label: 'settings', icon: Settings },
    ...(user.isStaff ? [{ href: '/admin', label: 'admin', icon: ShieldHalf }] as const : []),
  ] as const;
}

/** Account menu (desktop): avatar button with a dropdown. Escape or a click outside closes it. */
function AccountMenu({ user, onSignOut }: { user: User; onSignOut: () => void }) {
  const t = useTranslations('nav');
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const pathname = usePathname();

  useEffect(() => { setOpen(false); }, [pathname]);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); button.current?.focus(); } };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    box.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);

  return (
    <div ref={box} className="relative">
      <button ref={button} type="button" aria-haspopup="menu" aria-expanded={open} aria-controls="account-menu" onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-2 rounded-full border border-white/20 py-1 pl-1 pr-3 hover:bg-white/10">
        <Avatar name={user.fullName} src={user.avatarUrl} size={32} />
        <span className="max-w-[8rem] truncate text-[0.95rem] font-semibold">{firstName(user.fullName)}</span>
        <ChevronDown className={cn('size-4 transition-transform', open && 'rotate-180')} aria-hidden />
        <span className="sr-only">{t('accountMenu')}</span>
      </button>
      {open && (
        <div id="account-menu" role="menu" aria-label={t('account')} className="absolute right-0 top-[calc(100%+0.5rem)] w-64 overflow-hidden rounded-2xl border border-line bg-white py-2 text-night shadow-[var(--shadow-pop)] animate-rise">
          <div className="border-b border-line px-4 pb-3 pt-1">
            <p className="truncate font-bold">{user.fullName}</p>
            <p className="truncate text-sm text-ink-muted">{user.email}</p>
          </div>
          <div className="py-1">
            {accountLinks(user).map(({ href, label, icon: Icon }) => (
              <NextLink key={href} href={href} role="menuitem" className="flex items-center gap-3 px-4 py-2.5 text-[0.95rem] font-medium hover:bg-paper focus:bg-paper focus:outline-none">
                <Icon className="size-4 text-ink-muted" aria-hidden />{t(label)}
              </NextLink>
            ))}
          </div>
          <div className="border-t border-line pt-1">
            <button type="button" role="menuitem" onClick={() => { setOpen(false); onSignOut(); }} className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-[0.95rem] font-medium text-coral-700 hover:bg-coral-50 focus:bg-coral-50 focus:outline-none">
              <LogOut className="size-4" aria-hidden />{t('signOut')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Site header. Shows Log in / Register to visitors, and Dashboard plus an account menu to people who are
 * signed in. The server passes a hint (the session marker cookie) so the right buttons appear at once;
 * the API then confirms who it is, and again whenever the tab comes back into view.
 */
export function SiteNav({ signedInHint = false }: { signedInHint?: boolean }) {
  const t = useTranslations('nav');
  const tc = useTranslations('common');
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const { status, user, logout, refresh } = useAuth();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = ''; };
  }, [open]);

  // Another tab may have signed in or out while this one was in the background (checked at most every 30 s).
  const lastCheck = useRef(0);
  useEffect(() => {
    const recheck = () => {
      if (document.visibilityState !== 'visible' || Date.now() - lastCheck.current < 30_000) return;
      lastCheck.current = Date.now();
      void refresh();
    };
    document.addEventListener('visibilitychange', recheck);
    return () => document.removeEventListener('visibilitychange', recheck);
  }, [refresh]);

  const current = (href: string) => (href === '/' ? pathname === '/' : href === '/auctions' ? pathname.startsWith('/auctions') : false);
  const signedIn = status === 'authenticated' && !!user;
  const pending = status === 'loading';
  const signOut = () => { void logout(); };

  let desktopActions: ReactNode;
  if (signedIn) {
    desktopActions = (
      <>
        <NextLink href="/dashboard" className="inline-flex h-10 items-center gap-1.5 rounded-full bg-marigold-400 px-5 text-[0.95rem] font-bold text-night transition-colors hover:bg-marigold-300">
          <LayoutDashboard className="size-4" aria-hidden />{t('dashboard')}
        </NextLink>
        <AccountMenu user={user} onSignOut={signOut} />
      </>
    );
  } else if (pending && signedInHint) {
    // Probably signed in: hold the space of the signed-in buttons until the API confirms.
    desktopActions = <div className="flex items-center gap-2" aria-hidden><div className="h-10 w-32 animate-pulse rounded-full bg-white/15" /><div className="h-10 w-28 animate-pulse rounded-full bg-white/10" /></div>;
  } else {
    desktopActions = (
      <>
        <Link href="/login" className="rounded-md px-3.5 py-2 text-[0.95rem] font-semibold text-white/85 hover:text-white">{t('logIn')}</Link>
        <Link href="/register" className="inline-flex h-10 items-center gap-1.5 rounded-full bg-marigold-400 px-5 text-[0.95rem] font-bold text-night transition-colors hover:bg-marigold-300">
          {t('register')} <ArrowUpRight className="size-4" aria-hidden />
        </Link>
      </>
    );
  }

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
        <div className="hidden items-center gap-2 lg:flex"><LanguageSwitcher signedIn={signedIn} />{desktopActions}</div>
        <div className="flex items-center gap-2 lg:hidden">
          <LanguageSwitcher signedIn={signedIn} />
          {signedIn && (
            <NextLink href="/dashboard" aria-label={t('dashboard')} className="rounded-full">
              <Avatar name={user.fullName} src={user.avatarUrl} size={36} />
            </NextLink>
          )}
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
          {signedIn && (
            <div className="mb-4 flex items-center gap-3 rounded-2xl bg-white/5 p-3">
              <Avatar name={user.fullName} src={user.avatarUrl} size={44} />
              <div className="min-w-0"><p className="truncate font-bold">{user.fullName}</p><p className="truncate text-sm text-white/60">{user.email}</p></div>
            </div>
          )}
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
          {signedIn ? (
            <div className="mt-6">
              <NextLink href="/dashboard" onClick={() => setOpen(false)} className="grid h-13 place-items-center rounded-full bg-marigold-400 py-3.5 text-lg font-bold text-night">{t('goToDashboard')}</NextLink>
              <ul className="mt-4 grid grid-cols-2 gap-2">
                {accountLinks(user).slice(1).map(({ href, label, icon: Icon }) => (
                  <li key={href}><NextLink href={href} onClick={() => setOpen(false)} className="flex items-center gap-2 rounded-xl border border-white/15 px-3 py-3 text-sm font-semibold"><Icon className="size-4 text-white/60" aria-hidden />{t(label)}</NextLink></li>
                ))}
              </ul>
              <button type="button" onClick={() => { setOpen(false); signOut(); }} className="mt-4 flex w-full items-center justify-center gap-2 rounded-full border border-white/25 py-3.5 font-semibold text-coral-500"><LogOut className="size-4" aria-hidden />{t('signOut')}</button>
            </div>
          ) : (
            <div className="mt-8 grid gap-3">
              <Link href="/register" onClick={() => setOpen(false)} className="grid h-13 place-items-center rounded-full bg-marigold-400 py-3.5 text-lg font-bold text-night">{t('register')}</Link>
              <Link href="/login" onClick={() => setOpen(false)} className="grid h-13 place-items-center rounded-full border border-white/25 py-3.5 text-lg font-semibold">{t('logIn')}</Link>
            </div>
          )}
          <p className="mt-10 text-sm text-white/50">{tc('tagline')}</p>
        </div>
      )}
    </header>
  );
}
