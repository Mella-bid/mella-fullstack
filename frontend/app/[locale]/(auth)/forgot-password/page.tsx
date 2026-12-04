import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { AuthShell } from '@/components/auth/auth-shell';
import { ForgotPasswordForm } from '@/components/auth/forgot-password-form';
import { Link } from '@/i18n/navigation';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('meta');
  return { title: t('forgotTitle') };
}

export default async function ForgotPasswordPage() {
  const t = await getTranslations('auth.forgot');
  return (
    <AuthShell
      title={t('title')}
      subtitle={t('subtitle')}
      footer={t.rich('remembered', { link: (c) => <Link href="/login" className="font-semibold text-blue-700 underline underline-offset-2">{c}</Link> })}
    >
      <ForgotPasswordForm />
    </AuthShell>
  );
}
