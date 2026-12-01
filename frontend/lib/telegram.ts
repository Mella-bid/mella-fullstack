/**
 * Telegram Mini App support (the Telegram phone and desktop apps open the site in their own browser).
 * Telegram does no authentication here: people sign in exactly as on the web. These helpers only make
 * the site feel native inside Telegram. They are pure so they can be tested without Telegram.
 */

/** Telegram's own script. Loaded only when the site was opened from the Mini App. */
export const TELEGRAM_SCRIPT = 'https://telegram.org/js/telegram-web-app.js';

/** Remembers, for this tab, that we run inside Telegram (the launch parameters are only in the first URL). */
export const TELEGRAM_SESSION_KEY = 'mella:telegram';

/** Telegram adds `#tgWebAppData=…&tgWebAppVersion=…` (or `?tgWebApp…`) to the address it opens. */
export function isTelegramLaunch(hash: string, search = ''): boolean {
  return /(^|[#&?])tgWebApp[A-Za-z]*=/.test(hash) || /(^|[?&])tgWebApp[A-Za-z]*=/.test(search);
}

/** The launch parameters carry Telegram's signed user data; nothing uses it, so drop it from the address bar/history. */
export function stripTelegramHash(hash: string): string {
  return isTelegramLaunch(hash) ? '' : hash;
}

/** Pages that are a "home" inside Telegram: no back button there. */
const ROOTS = ['/', '/login', '/register', '/dashboard', '/admin'];
export const isRootPath = (path: string) => ROOTS.includes(path.replace(/\/$/, '') || '/');

/** Where the back button goes when there is no earlier page in this Mini App session. */
export function parentRoot(path: string): string {
  if (path.startsWith('/admin')) return '/admin';
  if (path.startsWith('/dashboard')) return '/dashboard';
  return '/';
}

export type LinkAction =
  | { kind: 'default' }
  | { kind: 'internal'; path: string } // same site, but asked for a new tab: stay in the Mini App
  | { kind: 'external'; url: string }; // another website: open in the phone's browser

/** Decides what a tapped link should do inside Telegram, where new tabs do not exist. */
export function classifyLink(href: string, target: string | null, origin: string): LinkAction {
  let url: URL;
  try { url = new URL(href, origin); } catch { return { kind: 'default' }; }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return { kind: 'default' }; // mailto:, tel: …
  if (url.origin !== origin) return { kind: 'external', url: url.href };
  if (target === '_blank') return { kind: 'internal', path: `${url.pathname}${url.search}${url.hash}` };
  return { kind: 'default' };
}

/** The small part of Telegram's WebApp object that Mella uses. */
export interface TelegramWebApp {
  ready(): void;
  expand(): void;
  disableVerticalSwipes?(): void;
  setHeaderColor?(color: string): void;
  setBackgroundColor?(color: string): void;
  openLink(url: string): void;
  isVersionAtLeast?(version: string): boolean;
  BackButton: { show(): void; hide(): void; onClick(cb: () => void): void; offClick(cb: () => void): void };
}

declare global {
  interface Window { Telegram?: { WebApp?: TelegramWebApp } }
}
