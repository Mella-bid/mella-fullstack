'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { PasswordField } from '@/components/ui/field';
import { Card, CardHeader, FormAlert } from '@/components/ui/primitives';
import { useAuth } from '@/hooks/use-auth';
import { useToast } from '@/hooks/use-toast';
import { applyApiErrors, errorMessage } from '@/lib/forms';
import { formatDate } from '@/lib/utils';
import { passwordChangeSchema, type PasswordChangeValues } from '@/lib/validation';
import { profileService } from '@/services/profile';

export function SecuritySettings() {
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
      toast.success(res.otherSessionsSignedOut > 0
        ? `Password changed. ${res.otherSessionsSignedOut} other device${res.otherSessionsSignedOut === 1 ? ' was' : 's were'} signed out.`
        : 'Password changed.');
    } catch (e) { if (!applyApiErrors(e, setError)) setFormError(errorMessage(e)); }
  }

  if (!user) return null;
  return (
    <>
      <Card>
        <CardHeader title="Change password" description="Changing your password signs you out everywhere else." />
        <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-5 p-5 sm:p-6">
          {formError && <FormAlert>{formError}</FormAlert>}
          <div className="max-w-md space-y-5">
            <PasswordField label="Current password" autoComplete="current-password" error={errors.currentPassword?.message} {...register('currentPassword')} />
            <PasswordField label="New password" autoComplete="new-password" hint="At least 10 characters, with a letter and a number." error={errors.newPassword?.message} {...register('newPassword')} />
            <PasswordField label="Confirm new password" autoComplete="new-password" error={errors.confirmPassword?.message} {...register('confirmPassword')} />
          </div>
          <div><Button type="submit" loading={isSubmitting}>Update password</Button></div>
        </form>
      </Card>

      <Card>
        <CardHeader title="How your account is protected" />
        <ul className="divide-y divide-line">
          {[
            ['Password last changed', formatDate(user.passwordChangedAt, true)],
            ['Last sign-in', user.lastLoginAt ? formatDate(user.lastLoginAt, true) : 'This session'],
          ].map(([k, v]) => (
            <li key={k} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 text-sm sm:px-6"><span className="text-ink-muted">{k}</span><span className="font-semibold">{v}</span></li>
          ))}
          <li className="flex items-start gap-3 px-5 py-4 text-sm text-ink-soft sm:px-6">
            <ShieldCheck className="mt-0.5 size-5 shrink-0 text-leaf-500" aria-hidden />
            <p>After several failed sign-in attempts, sign-in is paused for a few minutes. Review what happened on your account in your <Link href="/dashboard/activity" className="font-semibold text-blue-700 underline underline-offset-2">activity</Link> and end unknown sessions under <Link href="/dashboard/settings/sessions" className="font-semibold text-blue-700 underline underline-offset-2">devices</Link>.</p>
          </li>
        </ul>
      </Card>
    </>
  );
}
