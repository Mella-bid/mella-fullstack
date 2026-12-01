'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { ShieldCheck } from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { PasswordField } from '@/components/ui/field';
import { Card, CardHeader, FormAlert } from '@/components/ui/primitives';
import { useAuth } from '@/hooks/use-auth';
import { useDateFormat } from '@/hooks/use-date-format';
import { useToast } from '@/hooks/use-toast';
import { applyApiErrors, errorMessage } from '@/lib/forms';
import { passwordChangeSchema, type PasswordChangeValues } from '@/lib/validation';
import { profileService } from '@/services/profile';

const linkCls = 'font-semibold text-blue-700 underline underline-offset-2';

export function SecuritySettings() {
  const t = useTranslations('dash.security');
  const fmt = useDateFormat();
  const { user } = useAuth();
  const toast = useToast();
  const [formError, setFormError] = useState<string | null>(null);
  const { register, handleSubmit, setError, reset, formState: { errors, isSubmitting } } = useForm<PasswordChangeValues>({
    resolver: zodResolver(passwordChangeSchema),
    defaultValues: { currentPassword: '', newPassword: '', confirmPassword: '' },
  });

  async function onSubmit(v: PasswordChangeValues) {
    setFormError(null);
    try {
      const res = await profileService.changePassword(v);
      reset();
      toast.success(res.otherSessionsSignedOut > 0 ? t('changedOthers', { count: res.otherSessionsSignedOut }) : t('changed'));
    } catch (e) { if (!applyApiErrors(e, setError)) setFormError(errorMessage(e)); }
  }

  if (!user) return null;
  return (
    <>
      <Card>
        <CardHeader title={t('title')} description={t('description')} />
        <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-5 p-5 sm:p-6">
          {formError && <FormAlert>{formError}</FormAlert>}
          <div className="max-w-md space-y-5">
            <PasswordField label={t('current')} autoComplete="current-password" error={errors.currentPassword?.message} {...register('currentPassword')} />
            <PasswordField label={t('new')} autoComplete="new-password" hint={t('hint')} error={errors.newPassword?.message} {...register('newPassword')} />
            <PasswordField label={t('confirm')} autoComplete="new-password" error={errors.confirmPassword?.message} {...register('confirmPassword')} />
          </div>
          <div><Button type="submit" loading={isSubmitting}>{t('submit')}</Button></div>
        </form>
      </Card>

      <Card>
        <CardHeader title={t('protectedTitle')} />
        <ul className="divide-y divide-line">
          {[
            [t('passwordChanged'), fmt.dateTime(user.passwordChangedAt)],
            [t('lastSignIn'), user.lastLoginAt ? fmt.dateTime(user.lastLoginAt) : t('thisSession')],
          ].map(([k, v]) => (
            <li key={k} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 text-sm sm:px-6"><span className="text-ink-muted">{k}</span><span className="font-semibold">{v}</span></li>
          ))}
          <li className="flex items-start gap-3 px-5 py-4 text-sm text-ink-soft sm:px-6">
            <ShieldCheck className="mt-0.5 size-5 shrink-0 text-leaf-500" aria-hidden />
            <p>{t.rich('tip', {
              activity: (c) => <Link href="/dashboard/activity" className={linkCls}>{c}</Link>,
              devices: (c) => <Link href="/dashboard/settings/sessions" className={linkCls}>{c}</Link>,
            })}</p>
          </li>
        </ul>
      </Card>
    </>
  );
}
