'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { Checkbox, Field, PasswordField } from '@/components/ui/field';
import { FormAlert } from '@/components/ui/primitives';
import { useAuth } from '@/hooks/use-auth';
import { applyApiErrors, errorMessage } from '@/lib/forms';
import { safeNext } from '@/lib/utils';
import { loginSchema, type LoginValues } from '@/lib/validation';

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const { login, status } = useAuth();
  const [formError, setFormError] = useState<string | null>(null);
  const next = safeNext(params.get('next'));

  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { identifier: '', password: '', rememberMe: false },
  });

  // Already signed in (for example a returning visitor): skip the form.
  useEffect(() => { if (status === 'authenticated') router.replace(next); }, [status, next, router]);

  async function onSubmit(values: LoginValues) {
    setFormError(null);
    try {
      await login(values);
      router.replace(next);
    } catch (e) {
      if (!applyApiErrors(e, setError)) setFormError(errorMessage(e));
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-5">
      {params.get('reset') && <p role="status" className="rounded-xl bg-leaf-50 px-4 py-3 text-sm font-medium text-leaf-700">Your password is changed. Sign in with the new one.</p>}
      {params.get('registered') && <p role="status" className="rounded-xl bg-leaf-50 px-4 py-3 text-sm font-medium text-leaf-700">Your account is ready. Sign in to continue.</p>}
      {formError && <FormAlert>{formError}</FormAlert>}
      <Field label="Email, phone or Telegram username" autoComplete="username" autoCapitalize="none" spellCheck={false} placeholder="you@example.com" error={errors.identifier?.message} {...register('identifier')} />
      <PasswordField label="Password" autoComplete="current-password" error={errors.password?.message} {...register('password')} />
      <div className="flex items-center justify-between gap-4">
        <Checkbox label="Keep me signed in on this device" {...register('rememberMe')} />
        <Link href="/forgot-password" className="shrink-0 text-sm font-semibold text-blue-700 underline underline-offset-2">Forgot password?</Link>
      </div>
      <Button type="submit" size="lg" className="w-full" loading={isSubmitting}>Sign in</Button>
      <p className="text-center text-sm text-ink-muted">
        Having trouble? Failed attempts pause sign-in for a few minutes. <Link href="/#faq" className="font-semibold text-blue-700 underline underline-offset-2">Read the FAQ</Link>
      </p>
    </form>
  );
}
