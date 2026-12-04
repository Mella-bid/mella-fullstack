'use client';

import { Check, Globe } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter as useNextRouter } from 'next/navigation';
import { useEffect, useId, useRef, useState, useTransition } from 'react';
import { usePathname, useRouter } from '@/i18n/navigation';
import { LOCALE_LABELS, localizePath, routing, type AppLocale } from '@/i18n/routing';
import { rememberPick, saveAccountLanguage, writeLocaleCookie } from '@/lib/account-language';
import { cn } from '@/lib/utils';

interface Props {
  /** "prefixed": public pages whose URL carries the language. "cookie": dashboard and admin. */
  mode?: 'prefixed' | 'cookie';
  /** When signed in, the choice is also stored on the account. */
  signedIn?: boolean;
  tone?: 'light' | 'dark';
  className?: string;
  /** Opens the menu upwards (for use at the bottom of a drawer). */
  align?: 'down' | 'up';
}

/**
 * Language menu. Switching never reloads the page: on public pages it is a client-side navigation to the
 * same page under the new prefix (only the server-rendered content is fetched again), elsewhere it saves
 * the choice and refreshes the server components in place.
 */
export function LanguageSwitcher({ mode = 'prefixed', signedIn, tone = 'light', className, align = 'down' }: Props) {
  const t = useTranslations('language');
  const locale = useLocale() as AppLocale;
  const pathname = usePathname();
  const router = useRouter();
  const nextRouter = useNextRouter();
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);

  // When the menu opens, warm the router cache for the other languages so the switch feels instant.
  // Uses the plain Next.js router: next-intl's prefetch also rewrites the language cookie. Only prefixed
  // URLs are prefetched, because the unprefixed English URL is resolved through that cookie.
  useEffect(() => {
    if (!open || mode !== 'prefixed') return;
    for (const l of routing.locales) if (l !== locale && l !== routing.defaultLocale) nextRouter.prefetch(localizePath(pathname, l));
  }, [open, mode, locale, pathname, nextRouter]);

  function choose(next: AppLocale) {
    setOpen(false);
    if (next === locale) return;
    if (signedIn) saveAccountLanguage(next); else rememberPick();
    startTransition(() => {
      if (mode === 'prefixed') {
        // Keep filters (?category=…) and the section anchor when changing language.
        router.replace(`${pathname}${window.location.search}${window.location.hash}`, { locale: next, scroll: false });
      } else {
        writeLocaleCookie(next);
        nextRouter.refresh();
      }
    });
  }

  const dark = tone === 'dark';
  return (
    <div ref={root} className={cn('relative', className)}>
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        aria-label={t('current', { language: LOCALE_LABELS[locale].native })}
        onClick={() => setOpen((o) => !o)}
        className={cn(
          'inline-flex h-10 items-center gap-1.5 rounded-full border px-3 text-sm font-semibold transition-colors',
          dark ? 'border-line-strong text-ink-soft hover:border-indigo-ink hover:text-indigo-ink' : 'border-white/20 text-white/85 hover:border-white/50 hover:text-white',
          pending && 'opacity-70',
        )}
      >
        <Globe className={cn('size-4', pending && 'animate-spin')} aria-hidden />
        <span lang={locale}>{LOCALE_LABELS[locale].short}</span>
      </button>
      {open && (
        <ul
          id={menuId}
          role="menu"
          aria-label={t('choose')}
          className={cn(
            'absolute right-0 z-[60] min-w-44 overflow-hidden rounded-xl border border-line bg-white py-1 text-indigo-ink shadow-[var(--shadow-pop)]',
            align === 'up' ? 'bottom-full mb-2' : 'top-full mt-2',
          )}
        >
          {routing.locales.map((l) => (
            <li key={l} role="none">
              <button
                type="button"
                role="menuitemradio"
                aria-checked={l === locale}
                lang={l}
                onClick={() => choose(l)}
                className="flex w-full items-center justify-between gap-4 px-4 py-2.5 text-left text-[0.95rem] font-medium hover:bg-paper focus:bg-paper focus:outline-none"
              >
                {LOCALE_LABELS[l].native}
                {l === locale && <Check className="size-4 text-blue-600" aria-hidden />}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
