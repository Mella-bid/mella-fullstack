import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { AuthShell } from '@/components/auth/auth-shell';
import { LoginForm } from '@/components/auth/login-form';
import { ContinueWithTelegram } from '@/components/telegram/telegram-account';

export const metadata: Metadata = { title: 'Sign in' };

export default function LoginPage() {
  return (
    <AuthShell
      title="Welcome back"
      subtitle="Sign in with your email or phone number."
      footer={<>New to Mella? <Link href="/register" className="font-semibold text-blue-700 underline underline-offset-2">Create an account</Link></>}
    >
      <Suspense><ContinueWithTelegram /><LoginForm /></Suspense>
    </AuthShell>
  );
}
