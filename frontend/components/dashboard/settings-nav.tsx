'use client';

import { Laptop, LockKeyhole, UserRound } from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/utils';

const TABS = [
  { href: '/dashboard/settings/profile', label: 'profile', icon: UserRound },
  { href: '/dashboard/settings/security', label: 'security', icon: LockKeyhole },
  { href: '/dashboard/settings/sessions', label: 'devices', icon: Laptop },
] as const;

export function SettingsNav() {
  const t = useTranslations('dash.settings');
  const pathname = usePathname();
  return (
    <nav aria-label={t('label')} className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
      <ul className="flex min-w-max gap-1 border-b border-line">
        {TABS.map(({ href, label, icon: Icon }) => {
          const active = pathname === href;
          return (
            <li key={href}>
              <Link href={href} aria-current={active ? 'page' : undefined} className={cn('-mb-px flex items-center gap-2 border-b-[3px] px-4 py-3 text-[0.95rem] font-semibold transition-colors', active ? 'border-blue-600 text-blue-800' : 'border-transparent text-ink-soft hover:text-indigo-ink')}>
                <Icon className="size-4" aria-hidden />{t(label)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
