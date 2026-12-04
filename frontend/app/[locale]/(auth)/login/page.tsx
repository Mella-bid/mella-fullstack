import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Suspense } from 'react';
import { AuthShell } from '@/components/auth/auth-shell';
import { LoginForm } from '@/components/auth/login-form';
import { ContinueWithTelegram } from '@/components/telegram/telegram-account';
import { Link } from '@/i18n/navigation';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('meta');
  return { title: t('signInTitle') };
}

export default async function LoginPage() {
  const t = await getTranslations('auth.login');
  return (
    <AuthShell
      title={t('title')}
      subtitle={t('subtitle')}
      footer={t.rich('newHere', { link: (c) => <Link href="/register" className="font-semibold text-blue-700 underline underline-offset-2">{c}</Link> })}
    >
      <Suspense><ContinueWithTelegram /><LoginForm /></Suspense>
    </AuthShell>
  );
}
