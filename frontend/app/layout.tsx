import type { Metadata, Viewport } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { cookies } from 'next/headers';
import type { ReactNode } from 'react';
import { TelegramMiniApp } from '@/components/telegram/telegram-mini-app';
import { AuthProvider } from '@/hooks/use-auth';
import { SESSION_MARKER_COOKIE } from '@/lib/session';
import { ToastProvider } from '@/hooks/use-toast';
import './globals.css';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('meta');
  return {
    title: { default: t('siteTitle'), template: '%s | Mella' },
    description: t('siteDescription'),
    applicationName: 'Mella',
    robots: { index: true, follow: true },
  };
}

export const viewport: Viewport = { themeColor: '#0c0f2e', colorScheme: 'light', width: 'device-width', initialScale: 1, viewportFit: 'cover' };

/**
 * One root layout for the whole app. The language comes from the URL on public pages and from the saved
 * choice in the dashboard and admin areas; public pages keep <html lang> current on client-side switches.
 *
 * Who is signed in is held once, here, for every area (public pages, dashboard, admin). The root layout stays
 * mounted on client-side navigation, so signing in or out anywhere shows at once everywhere; nothing depends
 * on a page copy built before the change.
 */
export default async function RootLayout({ children }: { children: ReactNode }) {
  const locale = await getLocale();
  const t = await getTranslations('common');
  // Without the session marker cookie there is no session to check: visitors who never signed in make no
  // "who am I" request at all. The marker is not the session; the API checks the real cookies every time.
  const signedInHint = (await cookies()).has(SESSION_MARKER_COOKIE);
  return (
    <html lang={locale}>
      <body>
        <a href="#main" className="sr-only z-[200] rounded-lg bg-white px-4 py-2 font-semibold focus:not-sr-only focus:fixed focus:left-4 focus:top-4">{t('skipToContent')}</a>
        <ToastProvider><AuthProvider checkSession={signedInHint}>{children}</AuthProvider></ToastProvider>
        <TelegramMiniApp />
      </body>
    </html>
  );
}
