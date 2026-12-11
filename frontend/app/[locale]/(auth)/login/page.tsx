import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Suspense } from 'react';
import { AuthShell } from '@/components/auth/auth-shell';
import { LoginForm } from '@/components/auth/login-form';
import { ContinueWithTelegram } from '@/components/telegram/telegram-account';
import { Link } from '@/i18n/navigation';
import { safeNext } from '@/lib/utils';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('meta');
  return { title: t('signInTitle') };
}

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function LoginPage({ searchParams }: Props) {
  const t = await getTranslations('auth.login');
  // Keep where the person was going (an auction, say) when they switch to creating an account.
  const raw = (await searchParams).next;
  const next = safeNext(typeof raw === 'string' ? raw : null, '');
  return (
    <AuthShell
      title={t('title')}
      subtitle={t('subtitle')}
      footer={t.rich('newHere', { link: (c) => <Link href={next ? `/register?next=${encodeURIComponent(next)}` : '/register'} className="font-semibold text-blue-700 underline underline-offset-2">{c}</Link> })}
    >
      <Suspense><ContinueWithTelegram /><LoginForm /></Suspense>
    </AuthShell>
  );
}
