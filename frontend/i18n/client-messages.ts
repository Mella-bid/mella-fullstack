import type { AbstractIntlMessages } from 'next-intl';

/**
 * Namespaces that client components need, per area. Server-only text (landing sections, legal pages)
 * stays on the server, and each area only ships the text it renders: a visitor on the public site
 * never downloads the dashboard or admin translations.
 */
export const PUBLIC_NAMESPACES = ['common', 'language', 'nav', 'tabs', 'room', 'countdown', 'hero', 'market', 'share', 'telegram', 'auctions', 'status', 'auth', 'validation'] as const;
export const DASHBOARD_NAMESPACES = ['common', 'language', 'tabs', 'countdown', 'market', 'share', 'telegram', 'auctions', 'status', 'auth', 'validation', 'dash', 'room', 'activity'] as const;
/** Admin is written in English; only shared components (forms, badges) need text. */
export const ADMIN_NAMESPACES = ['common', 'status', 'auctions', 'validation'] as const;

export function clientMessages(all: AbstractIntlMessages, namespaces: readonly string[] = PUBLIC_NAMESPACES): AbstractIntlMessages {
  return Object.fromEntries(namespaces.filter((n) => n in all).map((n) => [n, all[n]]));
}
