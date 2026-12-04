import { profileService } from '@/services/profile';
import { isAppLocale, LOCALE_COOKIE, localizePath, routing, stripLocale, type AppLocale } from '@/i18n/routing';
import type { User } from '@/types';

/** Remembers the language in this browser (read by the middleware and the dashboard). */
export function writeLocaleCookie(locale: AppLocale) {
  const { maxAge, sameSite } = routing.localeCookie as { maxAge: number; sameSite: string };
  document.cookie = `${LOCALE_COOKIE}=${locale}; path=/; max-age=${maxAge}; samesite=${sameSite}`;
}

/** Saves the choice on the account so notifications and other devices can follow it. Best effort. */
export function saveAccountLanguage(locale: AppLocale) {
  void profileService.update({ preferredLanguage: locale }).catch(() => undefined);
}

const PICKED = 'mella_language_picked';

/** Notes that the person chose this language themselves while signed out (see syncAccountLanguage). */
export function rememberPick() {
  try { sessionStorage.setItem(PICKED, '1'); } catch { /* private mode: the account's language wins instead */ }
}

function takePick(): boolean {
  try {
    const picked = sessionStorage.getItem(PICKED) === '1';
    sessionStorage.removeItem(PICKED);
    return picked;
  } catch { return false; }
}

/**
 * After sign-in, the account's saved language wins (so a person gets their language on any device).
 * Two exceptions take the language of the page instead, and save it: an account that never chose one,
 * and a person who switched language just before signing in.
 * Returns where to go next, in the right language.
 */
export function syncAccountLanguage(user: User, current: string, next: string): string {
  const saved = !takePick() && isAppLocale(user.preferredLanguage) ? user.preferredLanguage : null;
  const locale: AppLocale = saved ?? (isAppLocale(current) ? current : routing.defaultLocale);
  if (locale !== user.preferredLanguage) saveAccountLanguage(locale);
  writeLocaleCookie(locale);
  return localizePath(stripLocale(next), locale);
}
