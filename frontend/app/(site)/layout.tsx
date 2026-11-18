import type { ReactNode } from 'react';
import { SiteFooter } from '@/components/landing/footer';
import { SiteNav } from '@/components/landing/nav';

export default function SiteLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <SiteNav />
      <main id="main">{children}</main>
      <SiteFooter />
    </>
  );
}
