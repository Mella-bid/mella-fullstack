'use client';

import { ChevronRight, LogOut, ShieldHalf, Store } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import { LanguageSwitcher } from '@/components/i18n/language-switcher';
import { AddToHomeScreen } from '@/components/telegram/add-to-home-screen';
import { Avatar } from '@/components/ui/primitives';
import { useAuth } from '@/hooks/use-auth';
import { localizePath } from '@/i18n/routing';
import { NAV, useShell } from './shell';

const row = 'flex min-h-14 items-center gap-3 px-4 py-3 text-[0.98rem] font-semibold hover:bg-paper';

/**
 * Every account page as a plain, labelled list: what the "Account" tab of the phone menu opens.
 * (Wide screens have the same links in the sidebar.)
 */
export function AccountPage() {
  const t = useTranslations('dash.shell');
  const ta = useTranslations('dash.account');
  const locale = useLocale();
  const { user } = useAuth();
  const { unread, signOut } = useShell();
  if (!user) return null;

  return (
    <div className="mx-auto max-w-xl space-y-5">
      <div className="flex items-center gap-4 rounded-2xl border border-line bg-white p-4">
        <Avatar name={user.fullName} src={user.avatarUrl} size={56} />
        <div className="min-w-0">
          <h1 className="truncate text-xl font-extrabold">{user.fullName}</h1>
          <p className="truncate text-sm text-ink-muted">{user.email}</p>
        </div>
      </div>

      <nav aria-label={ta('title')} className="overflow-hidden rounded-2xl border border-line bg-white">
        <ul className="divide-y divide-line">
          {NAV.map(({ href, label, icon: Icon }) => (
            <li key={href}>
              <Link href={href} className={row}>
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-blue-50 text-blue-700"><Icon className="size-5" aria-hidden /></span>
                <span className="flex-1">{t(`nav.${label}`)}</span>
                {href.endsWith('notifications') && unread > 0 && (
                  <span className="grid min-w-6 place-items-center rounded-full bg-coral-500 px-1.5 text-xs font-bold text-white" aria-label={t('unread', { count: unread })}>{unread > 99 ? '99+' : unread}</span>
                )}
                <ChevronRight className="size-4 text-ink-muted" aria-hidden />
              </Link>
            </li>
          ))}
          {user.isStaff && (
            <li>
              <Link href="/admin" className={row}>
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-indigo-ink text-white"><ShieldHalf className="size-5" aria-hidden /></span>
                <span className="flex-1">{t('adminWorkspace')}</span>
                <ChevronRight className="size-4 text-ink-muted" aria-hidden />
              </Link>
            </li>
          )}
          <li>
            <Link href={localizePath('/auctions', locale)} className={row}>
              <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-marigold-300/50 text-night"><Store className="size-5" aria-hidden /></span>
              <span className="flex-1">{ta('site')}</span>
              <ChevronRight className="size-4 text-ink-muted" aria-hidden />
            </Link>
          </li>
        </ul>
      </nav>

      <div className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-white px-4 py-3">
        <span className="font-semibold">{ta('language')}</span>
        <LanguageSwitcher mode="cookie" signedIn tone="dark" />
      </div>

      <AddToHomeScreen />

      <button type="button" onClick={() => void signOut()} className="flex h-13 w-full items-center justify-center gap-2 rounded-2xl border border-coral-500/30 bg-white py-3.5 font-bold text-coral-700 hover:bg-coral-50">
        <LogOut className="size-5" aria-hidden />{t('signOut')}
      </button>
    </div>
  );
}
