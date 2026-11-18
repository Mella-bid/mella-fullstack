import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { ToastProvider } from '@/hooks/use-toast';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'Mella – Bid. Win. Enjoy.', template: '%s | Mella' },
  description: 'Mella runs fair online auctions in Ethiopia. Pay a small registration fee, place your bids, and get every fee back if an auction misses its goal.',
  applicationName: 'Mella',
  robots: { index: true, follow: true },
};

export const viewport: Viewport = { themeColor: '#3341e5', width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <a href="#main" className="sr-only z-[200] rounded-lg bg-white px-4 py-2 font-semibold focus:not-sr-only focus:fixed focus:left-4 focus:top-4">Skip to content</a>
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
