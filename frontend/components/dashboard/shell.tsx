'use client';

import { Bell, Gavel, History, LayoutDashboard, LogOut, Menu, Receipt, RotateCcw, Settings, ShieldHalf, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Logo } from '@/components/brand/logo';
import { AddToHomeScreen } from '@/components/telegram/add-to-home-screen';
import { TelegramLinkBanner } from '@/components/telegram/telegram-account';
import { Avatar, Skeleton } from '@/components/ui/primitives';
import { useAuth } from '@/hooks/use-auth';
import { cn } from '@/lib/utils';
import { notificationsService } from '@/services/notifications';

export const NOTIFICATIONS_CHANGED = 'mella:notifications-changed';

const NAV = [
  { href: '/dashboard', label: 'Overview', icon: LayoutDashboard, match: (p: string) => p === '/dashboard' },
  { href: '/dashboard/auctions', label: 'Auctions', icon: Gavel, match: (p: string) => p.startsWith('/dashboard/auctions') },
  { href: '/dashboard/payments', label: 'Payments', icon: Receipt, match: (p: string) => p.startsWith('/dashboard/payments') },
  { href: '/dashboard/refunds', label: 'Refunds', icon: RotateCcw, match: (p: string) => p.startsWith('/dashboard/refunds') },
  { href: '/dashboard/notifications', label: 'Notifications', icon: Bell, match: (p: string) => p.startsWith('/dashboard/notifications') },
  { href: '/dashboard/activity', label: 'Activity', icon: History, match: (p: string) => p.startsWith('/dashboard/activity') },
  { href: '/dashboard/settings/profile', label: 'Settings', icon: Settings, match: (p: string) => p.startsWith('/dashboard/settings') },
];

/** Blocks the dashboard until the session is confirmed; sends visitors without one to sign in. */
export function DashboardShell({ children }: { children: ReactNode }) {
  const { status, user, logout } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [drawer, setDrawer] = useState(false);
  const [unread, setUnread] = useState(0);
  const signingOut = useRef(false);

  useEffect(() => {
    if (status === 'unauthenticated' && !signingOut.current) router.replace(`/login?next=${encodeURIComponent(pathname)}`);
  }, [status, pathname, router]);

  const loadUnread = useCallback(() => {
    notificationsService.list(1, 1).then((r) => setUnread(r.unreadCount)).catch(() => undefined);
  }, []);

  useEffect(() => {
    if (status !== 'authenticated') return;
    loadUnread();
    window.addEventListener(NOTIFICATIONS_CHANGED, loadUnread);
    return () => window.removeEventListener(NOTIFICATIONS_CHANGED, loadUnread);
  }, [status, loadUnread, pathname]);

  useEffect(() => { setDrawer(false); }, [pathname]);
  useEffect(() => {
    if (!drawer) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setDrawer(false); };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = ''; };
  }, [drawer]);

  if (status !== 'authenticated' || !user) {
    return (
      <div className="min-h-dvh bg-paper p-6" role="status" aria-label="Loading your dashboard">
        <Skeleton className="h-10 w-40" />
        <Skeleton className="mt-8 h-40 w-full max-w-3xl" />
        <Skeleton className="mt-4 h-64 w-full max-w-3xl" />
      </div>
    );
  }

  async function signOut() {
    signingOut.current = true; // deliberate sign-out: go to a clean /login, not /login?next=…
    await logout();
    router.replace('/login');
  }

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="px-5 pb-4 pt-5"><Logo href="/dashboard" /></div>
      <nav aria-label="Dashboard" className="flex-1 px-3">
        <ul className="space-y-1">
          {NAV.map(({ href, label, icon: Icon, match }) => {
            const active = match(pathname);
            return (
              <li key={href}>
                <Link
                  href={href}
                  aria-current={active ? 'page' : undefined}
                  className={cn('relative flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-[0.95rem] font-semibold transition-colors', active ? 'bg-blue-50 text-blue-800' : 'text-ink-soft hover:bg-paper hover:text-indigo-ink')}
                >
                  {active && <span aria-hidden className="absolute -left-3 top-2 h-[calc(100%-1rem)] w-1 rounded-r-full bg-blue-600" />}
                  <Icon className="size-5" aria-hidden />
                  {label}
                  {href.endsWith('notifications') && unread > 0 && (
                    <span className="ml-auto grid min-w-6 place-items-center rounded-full bg-coral-500 px-1.5 text-xs font-bold text-white" aria-label={`${unread} unread`}>{unread > 99 ? '99+' : unread}</span>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      <div className="border-t border-line p-3">
        <AddToHomeScreen className="mb-2" />
        {user.isStaff && (
          <Link href="/admin" className="mb-2 flex items-center gap-3 rounded-xl bg-indigo-ink px-3.5 py-2.5 text-[0.95rem] font-semibold text-white hover:bg-indigo-deep">
            <ShieldHalf className="size-5" aria-hidden />Admin workspace
          </Link>
        )}
        <div className="flex items-center gap-3 rounded-xl px-2 py-2">
          <Avatar name={user.fullName} src={user.avatarUrl} size={40} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-bold">{user.fullName}</p>
            <p className="truncate text-xs text-ink-muted">{user.email}</p>
          </div>
        </div>
        <button type="button" onClick={signOut} className="mt-1 flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-[0.95rem] font-semibold text-ink-soft hover:bg-coral-50 hover:text-coral-700">
          <LogOut className="size-5" aria-hidden />Sign out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-dvh bg-paper lg:grid lg:grid-cols-[16.5rem_minmax(0,1fr)]">
      <aside className="sticky top-0 hidden h-dvh border-r border-line bg-white lg:block">{sidebar}</aside>

      <div className="min-w-0">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-line bg-white px-4 lg:hidden">
          <Logo href="/dashboard" />
          <div className="flex items-center gap-1">
            <Link href="/dashboard/notifications" className="relative grid size-11 place-items-center rounded-xl hover:bg-paper" aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}>
              <Bell className="size-5" aria-hidden />
              {unread > 0 && <span aria-hidden className="absolute right-2.5 top-2.5 size-2.5 rounded-full bg-coral-500 ring-2 ring-white" />}
            </Link>
            <button type="button" onClick={() => setDrawer(true)} className="grid size-11 place-items-center rounded-xl hover:bg-paper" aria-label="Open menu" aria-expanded={drawer} aria-controls="dashboard-drawer">
              <Menu className="size-5" aria-hidden />
            </button>
          </div>
        </header>

        {drawer && (
          <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu" id="dashboard-drawer">
            <button type="button" className="absolute inset-0 bg-indigo-deep/55" onClick={() => setDrawer(false)} aria-label="Close menu" tabIndex={-1} />
            <div className="absolute inset-y-0 left-0 w-[19rem] max-w-[85%] animate-rise bg-white shadow-[var(--shadow-pop)]">
              <button type="button" onClick={() => setDrawer(false)} className="absolute right-3 top-4 grid size-10 place-items-center rounded-xl hover:bg-paper" aria-label="Close menu"><X className="size-5" aria-hidden /></button>
              {sidebar}
            </div>
          </div>
        )}

        <main id="main" className={cn('mx-auto w-full px-4 py-8 sm:px-8 lg:py-12', pathname.startsWith('/dashboard/auctions/') ? 'max-w-7xl' : 'max-w-5xl')}><TelegramLinkBanner />{children}</main>
      </div>
    </div>
  );
}
