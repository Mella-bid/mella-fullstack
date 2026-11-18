'use client';

import { Laptop, LockKeyhole, UserRound } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/utils';

const TABS = [
  { href: '/dashboard/settings/profile', label: 'Profile', icon: UserRound },
  { href: '/dashboard/settings/security', label: 'Security', icon: LockKeyhole },
  { href: '/dashboard/settings/sessions', label: 'Devices', icon: Laptop },
];

export function SettingsNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Settings" className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
      <ul className="flex min-w-max gap-1 border-b border-line">
        {TABS.map(({ href, label, icon: Icon }) => {
          const active = pathname === href;
          return (
            <li key={href}>
              <Link href={href} aria-current={active ? 'page' : undefined} className={cn('-mb-px flex items-center gap-2 border-b-[3px] px-4 py-3 text-[0.95rem] font-semibold transition-colors', active ? 'border-blue-600 text-blue-800' : 'border-transparent text-ink-soft hover:text-indigo-ink')}>
                <Icon className="size-4" aria-hidden />{label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
