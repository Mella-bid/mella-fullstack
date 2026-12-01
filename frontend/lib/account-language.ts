import { isAppLocale, LOCALE_COOKIE, localizePath, routing, stripLocale, type AppLocale } from '@/i18n/routing';
import type { User } from '@/types';

/** Remembers the language in this browser (read by the middleware and the dashboard). */
export function writeLocaleCookie(locale: AppLocale) {
  const { maxAge, sameSite } = routing.localeCookie as { maxAge: number; sameSite: string };
  document.cookie = `${LOCALE_COOKIE}=${locale}; path=/; max-age=${maxAge}; samesite=${sameSite}`;
}

/** Saves the choice on the account so notifications and other devices can follow it. Best effort. */
export function saveAccountLanguage(locale: AppLocale) {
  void fetch('/api/v1/profile', {
    method: 'PATCH',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ preferredLanguage: locale }),
  }).catch(() => undefined);
}

/**
 * After sign-in, the account's saved language wins (so a person gets their language on any device).
 * An account that never chose one adopts the language they signed in with.
 * Returns where to go next, in the right language.
 */
export function syncAccountLanguage(user: User, current: string, next: string): string {
  const saved = user.preferredLanguage;
  const locale: AppLocale = isAppLocale(saved) ? saved : isAppLocale(current) ? current : routing.defaultLocale;
  if (!isAppLocale(saved)) saveAccountLanguage(locale);
  writeLocaleCookie(locale);
  return localizePath(stripLocale(next), locale);
}
