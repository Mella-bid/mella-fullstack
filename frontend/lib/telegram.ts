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

// ------------------------------------------------------------------ sharing and deep links

/** The bot that hosts the Mini App. */
export const TELEGRAM_BOT = process.env.NEXT_PUBLIC_TELEGRAM_BOT || 'MellaBidsBot';

/** Telegram start parameters allow only letters, digits, "_" and "-" (max 512), which a UUID fits. */
export const auctionStartParam = (auctionId: string) => `auction_${auctionId}`;

/** Where a Mini App launched with a start parameter should open, or null to stay on the home page. */
export function startParamPath(param: string | null | undefined): string | null {
  const m = /^auction_([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.exec(param ?? '');
  return m ? `/auctions/${m[1].toLowerCase()}` : null;
}

/** A link that opens the Mini App inside Telegram, optionally straight on one page. */
export const miniAppLink = (startParam?: string) =>
  `https://t.me/${TELEGRAM_BOT}?startapp${startParam ? `=${encodeURIComponent(startParam)}` : ''}`;

/** Opens a chat with the bot and, on Start, sends it this parameter ("Connect Telegram"). */
export const botStartLink = (startParam: string) => `https://t.me/${TELEGRAM_BOT}?start=${encodeURIComponent(startParam)}`;

/** Telegram's share screen (pick a chat, add a message), prefilled with a link and text. */
export const telegramShareUrl = (url: string, text: string) =>
  `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`;

export interface TelegramContactResult {
  status?: string;
  response?: string;
  responseUnsafe?: { contact?: { phone_number?: string; user_id?: number; first_name?: string } };
}

/** "251912345678" or "+251 91 234 5678" as Telegram shows it → "+251912345678". */
export const telegramPhone = (raw: string | undefined) => {
  const digits = (raw ?? '').replace(/\D/g, '');
  return digits.length >= 8 && digits.length <= 15 ? `+${digits}` : null;
};

/** The home-screen shortcut states Telegram reports (Bot API 8.0+). */
export type HomeScreenStatus = 'unsupported' | 'unknown' | 'added' | 'missed';
/** Offer the shortcut only when Telegram supports it and it is not there yet. */
export const shouldOfferHomeScreen = (status: HomeScreenStatus) => status === 'missed' || status === 'unknown';

/** The small part of Telegram's WebApp object that Mella uses. */
export interface TelegramWebApp {
  ready(): void;
  expand(): void;
  disableVerticalSwipes?(): void;
  setHeaderColor?(color: string): void;
  setBackgroundColor?(color: string): void;
  openLink(url: string): void;
  openTelegramLink?(url: string): void;
  isVersionAtLeast?(version: string): boolean;
  /** Signed launch data; only the API can check it (with the bot token). */
  initData?: string;
  /** The same data unchecked: for display only, never for decisions. */
  initDataUnsafe?: { start_param?: string; user?: { id: number; first_name?: string; last_name?: string; username?: string; allows_write_to_pm?: boolean } };
  BackButton: { show(): void; hide(): void; onClick(cb: () => void): void; offClick(cb: () => void): void };
  HapticFeedback?: {
    impactOccurred(style: 'light' | 'medium' | 'heavy' | 'rigid' | 'soft'): void;
    notificationOccurred(type: 'error' | 'success' | 'warning'): void;
    selectionChanged(): void;
  };
  addToHomeScreen?(): void;
  /** Asks whether the bot may send this person messages (Bot API 6.9+). */
  requestWriteAccess?(cb?: (granted: boolean) => void): void;
  /**
   * Asks the user to share their own phone number (Bot API 6.9+). Newer clients pass the result object with
   * `response` (signed by Telegram, for the API to check) and `responseUnsafe` (display only).
   */
  requestContact?(cb: (shared: boolean, result?: TelegramContactResult) => void): void;
  checkHomeScreenStatus?(cb: (status: HomeScreenStatus) => void): void;
  onEvent?(event: string, cb: (...args: unknown[]) => void): void;
  offEvent?(event: string, cb: (...args: unknown[]) => void): void;
}

declare global {
  interface Window { Telegram?: { WebApp?: TelegramWebApp } }
}
