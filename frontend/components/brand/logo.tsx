import NextLink from 'next/link';
import { useTranslations } from 'next-intl';
import { Link as LocaleLink } from '@/i18n/navigation';
import { isUnprefixedPath } from '@/i18n/routing';
import { cn } from '@/lib/utils';

/** Registration-ticket mark: a notched ticket holding a hand-drawn "m". The notch is the brand motif. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn('size-8', className)} aria-hidden focusable="false">
      <path
        d="M6 5h20a4 4 0 0 1 4 4v4.2a2.8 2.8 0 0 0 0 5.6V23a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4v-4.2a2.8 2.8 0 0 0 0-5.6V9a4 4 0 0 1 4-4Z"
        fill="var(--color-blue-600)"
      />
      <path d="M9 21v-5.2a3.25 3.25 0 0 1 6.5 0V21m0-5.2a3.25 3.25 0 0 1 6.5 0V21" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="26" cy="7" r="3.2" fill="var(--color-marigold-400)" />
    </svg>
  );
}

interface LogoProps { href?: string; className?: string; tone?: 'dark' | 'light'; showTagline?: boolean }

export function Logo({ href = '/', className, tone = 'dark', showTagline = false }: LogoProps) {
  const t = useTranslations('common');
  // Dashboard and admin URLs carry no language prefix; public pages do.
  const Link = isUnprefixedPath(href) ? NextLink : LocaleLink;
  return (
    <Link href={href} className={cn('inline-flex items-center gap-2.5 rounded-lg', className)} aria-label={t('logoLabel')}>
      <LogoMark />
      <span className="flex flex-col leading-none">
        <span className={cn('display-wide font-display text-[1.65rem] font-extrabold tracking-tight', tone === 'dark' ? 'text-indigo-ink' : 'text-white')}>mella</span>
        {showTagline && <span className={cn('mt-1 text-[0.7rem] font-medium', tone === 'dark' ? 'text-ink-muted' : 'text-blue-200')}>{t('tagline')}</span>}
      </span>
    </Link>
  );
}
