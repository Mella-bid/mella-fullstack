import type { ReactNode } from 'react';

/** Sign-in pages. Who is signed in comes from the AuthProvider in the root layout. */
export default function AuthLayout({ children }: { children: ReactNode }) {
  return children;
}
