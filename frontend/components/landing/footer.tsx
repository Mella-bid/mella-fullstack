import { Mail, MapPin, Phone } from 'lucide-react';
import { useTranslations } from 'next-intl';
import NextLink from 'next/link';
import { Logo } from '@/components/brand/logo';
import { Link } from '@/i18n/navigation';
import { COMPANY } from '@/lib/company';
import { HAS_SUPPORT_EMAIL, SUPPORT_EMAIL } from '@/lib/utils';

const COLUMNS = [
  { title: 'explore', links: [{ href: '/auctions', label: 'auctions' }, { href: '/#marketplace', label: 'browse' }, { href: '/auctions?phase=live', label: 'liveNow' }, { href: '/#how', label: 'howItWorks' }, { href: '/#about', label: 'aboutMella' }] },
  { title: 'account', links: [{ href: '/register', label: 'register' }, { href: '/login', label: 'logIn' }, { href: '/dashboard', label: 'myDashboard' }] },
  { title: 'legal', links: [{ href: '/terms', label: 'terms' }, { href: '/privacy', label: 'privacy' }] },
] as const;

export function SiteFooter() {
  const t = useTranslations('footer');
  const tc = useTranslations('common');
  return (
    <footer className="bg-night text-white">
      <div className="mx-auto max-w-7xl px-5 pt-16 sm:px-8">
        <div className="grid gap-12 lg:grid-cols-[1.2fr_2fr]">
          <div>
            <Logo tone="light" />
            <p className="mt-6 max-w-sm text-white/60">{t('blurb')}</p>
            <address className="mt-6 space-y-2.5 text-[0.95rem] not-italic">
              {HAS_SUPPORT_EMAIL && (
                <a href={`mailto:${SUPPORT_EMAIL}`} className="flex items-center gap-2.5 break-all font-semibold text-marigold-300 hover:underline">
                  <Mail className="size-4 shrink-0" aria-hidden />{SUPPORT_EMAIL}
                </a>
              )}
              <a href={`tel:${COMPANY.phone}`} className="flex items-center gap-2.5 text-white/80 hover:text-white hover:underline">
                <Phone className="size-4 shrink-0 text-white/50" aria-hidden /><span className="tabular">{COMPANY.phoneDisplay}</span>
              </a>
              <p className="flex items-start gap-2.5 text-white/60"><MapPin className="mt-1 size-4 shrink-0 text-white/50" aria-hidden />{COMPANY.address}</p>
            </address>
          </div>
          <div className="grid grid-cols-2 gap-8 sm:grid-cols-3">
            {COLUMNS.map((c) => (
              <nav key={c.title} aria-label={t(c.title)}>
                <h2 className="text-xs font-bold uppercase tracking-[0.2em] text-white/45">{t(c.title)}</h2>
                <ul className="mt-4 space-y-2.5">
                  {c.links.map((l) => (
                    <li key={l.href}>{l.href.startsWith('/dashboard')
                      // The dashboard has no language prefix: it follows the saved choice.
                      ? <NextLink href={l.href} className="text-white/80 hover:text-white hover:underline">{t(l.label)}</NextLink>
                      : <Link href={l.href} className="text-white/80 hover:text-white hover:underline">{t(l.label)}</Link>}</li>
                  ))}
                </ul>
              </nav>
            ))}
          </div>
        </div>
        <p aria-hidden className="mt-16 select-none font-display text-[clamp(3rem,13vw,10.5rem)] font-black uppercase leading-[0.8] tracking-[-0.02em] text-white/[0.07] display-ultra">{tc('tagline')}</p>
        <div className="flex flex-col gap-2 border-t border-white/10 py-6 text-sm text-white/45 sm:flex-row sm:justify-between">
          <p>{t('rights', { year: new Date().getFullYear(), company: COMPANY.name })}</p>
          <p>{t('prices')}</p>
        </div>
      </div>
    </footer>
  );
}
