import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { AuthShell } from '@/components/auth/auth-shell';
import { RegisterForm } from '@/components/auth/register-form';
import { Link } from '@/i18n/navigation';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('meta');
  return { title: t('registerTitle') };
}

export default async function RegisterPage() {
  const t = await getTranslations('auth.register');
  return (
    <AuthShell
      title={t('title')}
      subtitle={t('subtitle')}
      footer={t.rich('haveAccount', { link: (c) => <Link href="/login" className="font-semibold text-blue-700 underline underline-offset-2">{c}</Link> })}
    >
      <RegisterForm />
    </AuthShell>
  );
}
