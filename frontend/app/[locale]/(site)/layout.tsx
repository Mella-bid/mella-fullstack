import { cookies } from 'next/headers';
import type { ReactNode } from 'react';
import { SiteFooter } from '@/components/landing/footer';
import { SiteNav } from '@/components/landing/nav';

export default async function SiteLayout({ children }: { children: ReactNode }) {
  // Only a hint (the cookie is the sign-in marker): lets the language switcher also save the choice to the account.
  const signedIn = (await cookies()).has('mella_auth');
  return (
    <>
      <SiteNav signedIn={signedIn} />
      <main id="main">{children}</main>
      <SiteFooter />
    </>
  );
}
