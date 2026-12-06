'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { Checkbox, Field, PasswordField } from '@/components/ui/field';
import { FormAlert } from '@/components/ui/primitives';
import { useAuth } from '@/hooks/use-auth';
import { Link } from '@/i18n/navigation';
import { syncAccountLanguage } from '@/lib/account-language';
import { applyApiErrors, errorMessage } from '@/lib/forms';
import { safeNext } from '@/lib/utils';
import { loginSchema, type LoginValues } from '@/lib/validation';

export function LoginForm() {
  const t = useTranslations('auth.login');
  const locale = useLocale();
  const router = useRouter();
  const params = useSearchParams();
  const { login, status, user: current } = useAuth();
  const [formError, setFormError] = useState<string | null>(null);
  // Without a ?next=, staff go to their workspace and customers to their dashboard.
  const nextFor = (u: { isStaff?: boolean } | null) => safeNext(params.get('next'), u?.isStaff ? '/admin' : '/dashboard');

  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { identifier: '', password: '', rememberMe: false },
  });

  // Already signed in (for example a returning visitor): skip the form.
  useEffect(() => { if (status === 'authenticated') router.replace(nextFor(current)); }, [status, current, router]); // eslint-disable-line react-hooks/exhaustive-deps

  async function onSubmit(values: LoginValues) {
    setFormError(null);
    try {
      const user = await login(values);
      router.replace(syncAccountLanguage(user, locale, nextFor(user)));
    } catch (e) {
      if (!applyApiErrors(e, setError)) setFormError(errorMessage(e));
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-5">
      {params.get('reset') && <p role="status" className="rounded-xl bg-leaf-50 px-4 py-3 text-sm font-medium text-leaf-700">{t('reset')}</p>}
      {params.get('registered') && <p role="status" className="rounded-xl bg-leaf-50 px-4 py-3 text-sm font-medium text-leaf-700">{t('registered')}</p>}
      {formError && <FormAlert>{formError}</FormAlert>}
      <Field label={t('identifier')} autoComplete="username" autoCapitalize="none" spellCheck={false} placeholder="you@example.com" error={errors.identifier?.message} {...register('identifier')} />
      <PasswordField label={t('password')} autoComplete="current-password" error={errors.password?.message} {...register('password')} />
      <div className="flex items-center justify-between gap-4">
        <Checkbox label={t('remember')} {...register('rememberMe')} />
        <Link href="/forgot-password" className="shrink-0 text-sm font-semibold text-blue-700 underline underline-offset-2">{t('forgot')}</Link>
      </div>
      <Button type="submit" size="lg" className="w-full" loading={isSubmitting}>{t('submit')}</Button>
      <p className="text-center text-sm text-ink-muted">
        {t.rich('trouble', { link: (c) => <Link href="/#faq" className="font-semibold text-blue-700 underline underline-offset-2">{c}</Link> })}
      </p>
    </form>
  );
}
