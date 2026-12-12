import type { ReactNode } from 'react';
import { SiteFooter } from '@/components/landing/footer';
import { SiteNav } from '@/components/landing/nav';
import { BottomNav, BottomNavSpacer } from '@/components/layout/bottom-nav';

/** Public pages. Who is signed in comes from the AuthProvider in the root layout, shared with every area. */
export default function SiteLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <SiteNav />
      <main id="main">{children}</main>
      <SiteFooter />
      <BottomNavSpacer />
      <BottomNav />
    </>
  );
}
