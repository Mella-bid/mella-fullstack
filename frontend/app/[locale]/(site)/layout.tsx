import { cookies } from 'next/headers';
import type { ReactNode } from 'react';
import { SiteFooter } from '@/components/landing/footer';
import { SiteNav } from '@/components/landing/nav';
import { AuthProvider } from '@/hooks/use-auth';

export default async function SiteLayout({ children }: { children: ReactNode }) {
  // The session marker cookie (not the session itself) lets the header show the right buttons at once;
  // the API confirms who is signed in straight after.
  const signedInHint = (await cookies()).has('mella_auth');
  return (
    <>
      <AuthProvider checkSession={signedInHint}><SiteNav signedInHint={signedInHint} /></AuthProvider>
      <main id="main">{children}</main>
      <SiteFooter />
    </>
  );
}
