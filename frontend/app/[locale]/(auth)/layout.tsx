import { cookies } from 'next/headers';
import type { ReactNode } from 'react';
import { AuthProvider } from '@/hooks/use-auth';

export default async function AuthLayout({ children }: { children: ReactNode }) {
  // Without the session marker cookie there is no session to check: skip the "who am I" call
  // (and its 401 + failed refresh) for visitors who are not signed in.
  const signedInHint = (await cookies()).has('mella_auth');
  return <AuthProvider checkSession={signedInHint}>{children}</AuthProvider>;
}
