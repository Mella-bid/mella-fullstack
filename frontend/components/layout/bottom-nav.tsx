'use client';

import { Bell, Gavel, Home, LogIn, Store, UserRound } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import NextLink from 'next/link';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/hooks/use-auth';
import { localizePath, stripLocale } from '@/i18n/routing';
import { cn } from '@/lib/utils';
import { notificationsService } from '@/services/notifications';

/** Fired when notifications are read, so every unread badge updates. */
export const NOTIFICATIONS_CHANGED = 'mella:notifications-changed';

/** A single auction page shows its own bid bar at the bottom instead of the menu. */
export const isAuctionPage = (path: string) => /^\/auctions\/[^/]+$/.test(stripLocale(path));

/**
 * The phone menu: five labelled tabs at the bottom of the screen, where a thumb reaches them.
 * Shown on the public site and in the dashboard; wide screens use the header and sidebar instead.
 */
export function BottomNav() {
  const t = useTranslations('tabs');
  const locale = useLocale();
  const raw = usePathname();
  const path = stripLocale(raw);
  const { status, user } = useAuth();
  const signedIn = status === 'authenticated' && !!user;
  const [unread, setUnread] = useState(0);

  const loadUnread = useCallback(() => {
    notificationsService.list(1, 1).then((r) => setUnread(r.unreadCount)).catch(() => undefined);
  }, []);
  useEffect(() => {
    if (!signedIn) { setUnread(0); return; }
    loadUnread();
    window.addEventListener(NOTIFICATIONS_CHANGED, loadUnread);
    return () => window.removeEventListener(NOTIFICATIONS_CHANGED, loadUnread);
  }, [signedIn, loadUnread, raw]);

  if (isAuctionPage(raw)) return null;

  // Account pages have no language prefix; public pages keep the current one.
  const pub = (p: string) => localizePath(p, locale);
  const guest = (p: string) => `${pub('/login')}?next=${encodeURIComponent(p)}`;
  const tabs = [
    { key: 'home', href: pub('/'), icon: Home, active: path === '/' },
    { key: 'auctions', href: pub('/auctions'), icon: Store, active: path.startsWith('/auctions') },
    { key: 'myBids', href: signedIn ? '/dashboard/auctions' : guest('/dashboard/auctions'), icon: Gavel, active: path.startsWith('/dashboard/auctions') },
    { key: 'alerts', href: signedIn ? '/dashboard/notifications' : guest('/dashboard/notifications'), icon: Bell, active: path.startsWith('/dashboard/notifications'), badge: unread },
    signedIn
      ? { key: 'account', href: '/dashboard/account', icon: UserRound, active: path === '/dashboard' || path.startsWith('/dashboard/account') || path.startsWith('/dashboard/settings') || path.startsWith('/dashboard/payments') || path.startsWith('/dashboard/refunds') || path.startsWith('/dashboard/activity') }
      : { key: 'signIn', href: pub('/login'), icon: LogIn, active: path === '/login' || path === '/register' },
  ];

  return (
    <nav aria-label={t('label')} className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-white/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-8px_24px_-16px_rgb(12_15_46/0.35)] backdrop-blur lg:hidden">
      <ul className="mx-auto grid max-w-lg grid-cols-5">
        {tabs.map(({ key, href, icon: Icon, active, badge }) => (
          <li key={key}>
            <NextLink
              href={href}
              aria-current={active ? 'page' : undefined}
              aria-label={key === 'alerts' && badge ? t('alertsUnread', { count: badge }) : undefined}
              className={cn('flex h-16 flex-col items-center justify-center gap-1 px-1 text-[0.7rem] font-semibold leading-none transition-colors', active ? 'text-blue-700' : 'text-ink-muted hover:text-night')}
            >
              <span className={cn('relative grid h-7 w-12 place-items-center rounded-full transition-colors', active && 'bg-blue-50')}>
                <Icon className="size-[1.35rem]" aria-hidden strokeWidth={active ? 2.4 : 2} />
                {!!badge && (
                  <span aria-hidden className="absolute -right-0.5 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-coral-500 px-1 text-[0.6rem] font-bold text-white ring-2 ring-white">{badge > 99 ? '99+' : badge}</span>
                )}
              </span>
              <span className="max-w-full truncate">{t(key as 'home')}</span>
            </NextLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** Space at the end of a page so the bottom menu (or an auction's bid bar) never covers content. */
export function BottomNavSpacer() {
  return <div aria-hidden className="h-[calc(4.5rem+env(safe-area-inset-bottom))] lg:hidden" />;
}
