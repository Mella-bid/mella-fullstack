import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { TelegramMiniApp } from '@/components/telegram/telegram-mini-app';
import { ToastProvider } from '@/hooks/use-toast';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'Mella – Bid. Win. Enjoy.', template: '%s | Mella' },
  description: 'Mella is Ethiopia’s online auction house. Register for a lot, pay the entry fee with Telebirr, and bid once our team has verified your payment.',
  applicationName: 'Mella',
  robots: { index: true, follow: true },
};

export const viewport: Viewport = { themeColor: '#0c0f2e', width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <a href="#main" className="sr-only z-[200] rounded-lg bg-white px-4 py-2 font-semibold focus:not-sr-only focus:fixed focus:left-4 focus:top-4">Skip to content</a>
        <ToastProvider>{children}</ToastProvider>
        <TelegramMiniApp />
      </body>
    </html>
  );
}
