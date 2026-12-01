'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { Checkbox, Field, PasswordField } from '@/components/ui/field';
import { FormAlert } from '@/components/ui/primitives';
import { useAuth } from '@/hooks/use-auth';
import { Link } from '@/i18n/navigation';
import { applyApiErrors, errorMessage } from '@/lib/forms';
import { cn } from '@/lib/utils';
import { passwordStrength, registerSchema, type RegisterValues } from '@/lib/validation';

const BAR = ['bg-coral-500', 'bg-coral-500', 'bg-marigold-500', 'bg-leaf-500', 'bg-leaf-500'];

export function RegisterForm() {
  const t = useTranslations('auth.register');
  const ts = useTranslations('auth.strength');
  const locale = useLocale();
  const router = useRouter();
  const { register: signUp, status } = useAuth();
  const [formError, setFormError] = useState<string | null>(null);

  const { register, handleSubmit, setError, watch, formState: { errors, isSubmitting } } = useForm<RegisterValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: { fullName: '', email: '', phone: '', telegramUsername: '', password: '', confirmPassword: '', acceptTerms: false },
  });
  const strength = passwordStrength(watch('password') ?? '');

  useEffect(() => { if (status === 'authenticated') router.replace('/dashboard'); }, [status, router]);

  async function onSubmit(values: RegisterValues) {
    setFormError(null);
    try {
      // The account starts in the language the person signed up in.
      await signUp({ ...values, preferredLanguage: locale });
      router.replace('/dashboard');
    } catch (e) {
      if (!applyApiErrors(e, setError)) setFormError(errorMessage(e));
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-5">
      {formError && <FormAlert>{formError}</FormAlert>}
      <Field label={t('fullName')} autoComplete="name" error={errors.fullName?.message} {...register('fullName')} />
      <Field label={t('email')} type="email" autoComplete="email" inputMode="email" autoCapitalize="none" spellCheck={false} error={errors.email?.message} {...register('email')} />
      <Field label={t('phone')} type="tel" autoComplete="tel" inputMode="tel" placeholder="0912 345 678" hint={t('phoneHint')} error={errors.phone?.message} {...register('phone')} />
      <Field label={t('telegram')} optional autoCapitalize="none" spellCheck={false} placeholder="@yourname" error={errors.telegramUsername?.message} {...register('telegramUsername')} />
      <div>
        <PasswordField label={t('password')} autoComplete="new-password" hint={t('passwordHint')} error={errors.password?.message} {...register('password')} />
        <div className="mt-2 flex items-center gap-3" aria-hidden={strength.score === 0 && !watch('password')}>
          <div className="grid flex-1 grid-cols-4 gap-1.5">
            {[0, 1, 2, 3].map((i) => <span key={i} className={cn('h-1.5 rounded-full', i < strength.score ? BAR[strength.score] : 'bg-paper-deep')} />)}
          </div>
          <span className="w-20 text-right text-xs font-semibold text-ink-soft">{watch('password') ? ts(String(strength.level) as '0') : ''}</span>
        </div>
      </div>
      <PasswordField label={t('confirmPassword')} autoComplete="new-password" error={errors.confirmPassword?.message} {...register('confirmPassword')} />
      <Checkbox
        label={t.rich('acceptTerms', {
          terms: (c) => <Link href="/terms" target="_blank" className="font-semibold text-blue-700 underline underline-offset-2">{c}</Link>,
          privacy: (c) => <Link href="/privacy" target="_blank" className="font-semibold text-blue-700 underline underline-offset-2">{c}</Link>,
        })}
        error={errors.acceptTerms?.message}
        {...register('acceptTerms')}
      />
      <Button type="submit" size="lg" className="w-full" loading={isSubmitting}>{t('submit')}</Button>
    </form>
  );
}
