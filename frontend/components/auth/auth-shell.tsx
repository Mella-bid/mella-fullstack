import type { ReactNode } from 'react';
import { Logo } from '@/components/brand/logo';
import { Ticket } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { LanguageSwitcher } from '@/components/i18n/language-switcher';

export function AuthShell({ title, subtitle, children, footer }: { title: string; subtitle: string; children: ReactNode; footer: ReactNode }) {
  const t = useTranslations('auth.aside');
  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)]">
      <div className="flex flex-col px-5 py-8 sm:px-10 lg:px-16">
        <div className="flex items-center justify-between gap-4">
          <Logo />
          <LanguageSwitcher tone="dark" />
        </div>
        <main id="main" className="mx-auto flex w-full max-w-[28rem] flex-1 flex-col justify-center py-10">
          <h1 className="display-wide text-4xl font-extrabold leading-tight">{title}</h1>
          <p className="mt-2 text-ink-soft">{subtitle}</p>
          <div className="mt-8">{children}</div>
          <div className="mt-8 text-center text-[0.95rem] text-ink-soft">{footer}</div>
        </main>
      </div>

      <aside aria-hidden className="relative hidden overflow-hidden bg-blue-600 text-white lg:block">
        <span className="font-ethiopic pointer-events-none absolute -right-10 -top-16 select-none text-[26rem] font-black leading-none text-blue-500/70">መላ</span>
        <span className="absolute -bottom-20 -left-16 size-80 rounded-full bg-marigold-400" />
        <div className="relative flex h-full flex-col justify-end p-14">
          <div className="max-w-sm rounded-2xl bg-white p-6 text-indigo-ink shadow-ticket" style={{ transform: 'rotate(-2deg)' }}>
            <Ticket className="size-7 text-blue-600" />
            <p className="mt-3 font-display text-2xl font-bold leading-tight">{t('title')}</p>
            <p className="mt-2 text-sm text-ink-soft">{t('body')}</p>
          </div>
        </div>
      </aside>
    </div>
  );
}
