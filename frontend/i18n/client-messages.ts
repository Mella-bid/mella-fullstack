import type { AbstractIntlMessages } from 'next-intl';

/**
 * Namespaces that client components need, per area. Server-only text (landing sections, legal pages)
 * stays on the server, and each area only ships the text it renders: a visitor on the public site
 * never downloads the dashboard or admin translations.
 */
export const PUBLIC_NAMESPACES = ['common', 'language', 'nav', 'countdown', 'liveBoard', 'auctions', 'status', 'auth', 'validation'] as const;
export const DASHBOARD_NAMESPACES = [...PUBLIC_NAMESPACES, 'dash', 'room', 'activity', 'notifications'] as const;
export const ADMIN_NAMESPACES = [...DASHBOARD_NAMESPACES, 'admin'] as const;

export function clientMessages(all: AbstractIntlMessages, namespaces: readonly string[] = PUBLIC_NAMESPACES): AbstractIntlMessages {
  return Object.fromEntries(namespaces.filter((n) => n in all).map((n) => [n, all[n]]));
}
