import { defineRouting } from 'next-intl/routing';

/**
 * Languages Mella speaks. English is the default and keeps its unprefixed URLs (/auctions);
 * the others live under a prefix (/am/auctions, /ti/auctions, /om/auctions) so each language
 * has its own indexable, shareable and cacheable address.
 */
export const routing = defineRouting({
  locales: ['en', 'am', 'ti', 'om'],
  defaultLocale: 'en',
  localePrefix: 'as-needed',
  // Remember the choice for a year (next-intl's default is a session cookie).
  localeCookie: { name: 'NEXT_LOCALE', maxAge: 60 * 60 * 24 * 365, sameSite: 'lax' },
});

export type AppLocale = (typeof routing.locales)[number];
export const LOCALE_COOKIE = 'NEXT_LOCALE';

/** Each language named in itself, so people can always find their own. */
export const LOCALE_LABELS: Record<AppLocale, { native: string; short: string }> = {
  en: { native: 'English', short: 'EN' },
  am: { native: 'አማርኛ', short: 'አማ' },
  ti: { native: 'ትግርኛ', short: 'ትግ' },
  om: { native: 'Afaan Oromoo', short: 'OM' },
};

/** Areas that are not part of the localized URL space: they follow the cookie instead. */
export const UNPREFIXED_AREAS = ['/dashboard', '/admin'];
export const isUnprefixedPath = (path: string) => UNPREFIXED_AREAS.some((p) => path === p || path.startsWith(`${p}/`));

/** The admin workspace is English-only; only the public site and the customer dashboard follow the language choice. */
export const ADMIN_LOCALE = 'en';
export const isAdminPath = (path: string) => path === '/admin' || path.startsWith('/admin/');
/** Request header set by the middleware on admin pages. */
export const AREA_HEADER = 'x-mella-area';

export const isAppLocale = (v: unknown): v is AppLocale => typeof v === 'string' && (routing.locales as readonly string[]).includes(v);

/** Adds the language prefix to a public path ("/auctions" → "/am/auctions"); English stays unprefixed. */
export function localizePath(path: string, locale: string): string {
  if (locale === routing.defaultLocale || !isAppLocale(locale) || isUnprefixedPath(path) || path.startsWith('/api/')) return path;
  return path === '/' ? `/${locale}` : `/${locale}${path}`;
}

/** Removes a language prefix ("/am/auctions" → "/auctions"). */
export function stripLocale(path: string): string {
  const seg = path.split('/')[1];
  if (!isAppLocale(seg)) return path;
  const rest = path.slice(seg.length + 1);
  return rest === '' ? '/' : rest;
}
