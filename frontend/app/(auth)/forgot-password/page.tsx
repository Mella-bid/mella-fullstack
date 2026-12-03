import type { Metadata } from 'next';
import Link from 'next/link';
import { AuthShell } from '@/components/auth/auth-shell';
import { ForgotPasswordForm } from '@/components/auth/forgot-password-form';

export const metadata: Metadata = { title: 'Forgot password' };

export default function ForgotPasswordPage() {
  return (
    <AuthShell
      title="Reset your password"
      subtitle="We’ll send a 6-digit code to the Telegram account linked to your Mella account."
      footer={<>Remembered it? <Link href="/login" className="font-semibold text-blue-700 underline underline-offset-2">Sign in</Link></>}
    >
      <ForgotPasswordForm />
    </AuthShell>
  );
}
