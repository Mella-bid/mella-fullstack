import type { Metadata } from 'next';
import Link from 'next/link';
import { AuthShell } from '@/components/auth/auth-shell';
import { RegisterForm } from '@/components/auth/register-form';

export const metadata: Metadata = { title: 'Create account' };

export default function RegisterPage() {
  return (
    <AuthShell
      title="Create your account"
      subtitle="It’s free and takes about a minute."
      footer={<>Already have an account? <Link href="/login" className="font-semibold text-blue-700 underline underline-offset-2">Sign in</Link></>}
    >
      <RegisterForm />
    </AuthShell>
  );
}
