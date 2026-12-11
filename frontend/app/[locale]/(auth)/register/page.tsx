import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { AuthShell } from '@/components/auth/auth-shell';
import { RegisterForm } from '@/components/auth/register-form';
import { Link } from '@/i18n/navigation';
import { safeNext } from '@/lib/utils';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('meta');
  return { title: t('registerTitle') };
}

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function RegisterPage({ searchParams }: Props) {
  const t = await getTranslations('auth.register');
  // After signing up, go back to where the person started (an auction, say).
  const raw = (await searchParams).next;
  const next = safeNext(typeof raw === 'string' ? raw : null, '');
  return (
    <AuthShell
      title={t('title')}
      subtitle={t('subtitle')}
      footer={t.rich('haveAccount', { link: (c) => <Link href={next ? `/login?next=${encodeURIComponent(next)}` : '/login'} className="font-semibold text-blue-700 underline underline-offset-2">{c}</Link> })}
    >
      <RegisterForm next={next || undefined} />
    </AuthShell>
  );
}
