import { cookies } from 'next/headers';
import type { ReactNode } from 'react';
import { SiteFooter } from '@/components/landing/footer';
import { SiteNav } from '@/components/landing/nav';
import { BottomNav, BottomNavSpacer } from '@/components/layout/bottom-nav';
import { AuthProvider } from '@/hooks/use-auth';

export default async function SiteLayout({ children }: { children: ReactNode }) {
  // The session marker cookie (not the session itself) lets the header show the right buttons at once;
  // the API confirms who is signed in straight after.
  const signedInHint = (await cookies()).has('mella_auth');
  return (
    // One session for the header, the page (auction pages take part and bid in place) and the phone menu.
    <AuthProvider checkSession={signedInHint}>
      <SiteNav signedInHint={signedInHint} />
      <main id="main">{children}</main>
      <SiteFooter />
      <BottomNavSpacer />
      <BottomNav />
    </AuthProvider>
  );
}
