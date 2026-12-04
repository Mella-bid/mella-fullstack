'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { Field, PasswordField } from '@/components/ui/field';
import { FormAlert } from '@/components/ui/primitives';
import { useRouter } from '@/i18n/navigation';
import { applyApiErrors, errorMessage } from '@/lib/forms';
import { TELEGRAM_BOT } from '@/lib/telegram';
import { SUPPORT_EMAIL } from '@/lib/utils';
import { forgotSchema, resetSchema, type ForgotValues, type ResetValues } from '@/lib/validation';
import { authService } from '@/services/auth';

const RESEND_SECONDS = 60;
const link = 'font-semibold text-blue-700 underline underline-offset-2';

/** Step 1 asks who you are; step 2 takes the code and the new password. */
export function ForgotPasswordForm() {
  const [identifier, setIdentifier] = useState<string | null>(null);
  return identifier === null
    ? <RequestStep onSent={setIdentifier} />
    : <ResetStep identifier={identifier} onBack={() => setIdentifier(null)} />;
}

function RequestStep({ onSent }: { onSent: (identifier: string) => void }) {
  const t = useTranslations('auth.forgot');
  const tl = useTranslations('auth.login');
  const [formError, setFormError] = useState<string | null>(null);
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm<ForgotValues>({
    resolver: zodResolver(forgotSchema), defaultValues: { identifier: '' },
  });

  async function onSubmit(v: ForgotValues) {
    setFormError(null);
    try { await authService.forgotPassword(v.identifier); onSent(v.identifier); }
    catch (e) { if (!applyApiErrors(e, setError)) setFormError(errorMessage(e)); }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-5">
      {formError && <FormAlert>{formError}</FormAlert>}
      <Field label={tl('identifier')} autoComplete="username" autoCapitalize="none" spellCheck={false} placeholder="you@example.com" error={errors.identifier?.message} {...register('identifier')} />
      <Button type="submit" size="lg" className="w-full" loading={isSubmitting}>{t('send')}</Button>
      <p className="text-sm text-ink-muted">{t.rich('help', { link: (c) => <a href={`mailto:${SUPPORT_EMAIL}`} className={link}>{c}</a> })}</p>
    </form>
  );
}

function ResetStep({ identifier, onBack }: { identifier: string; onBack: () => void }) {
  const t = useTranslations('auth.forgot');
  const tr = useTranslations('auth.register');
  const router = useRouter();
  const [formError, setFormError] = useState<string | null>(null);
  const [wait, setWait] = useState(RESEND_SECONDS);
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm<ResetValues>({
    resolver: zodResolver(resetSchema), defaultValues: { code: '', newPassword: '', confirmPassword: '' },
  });

  useEffect(() => {
    if (wait <= 0) return;
    const timer = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  async function resend() {
    setFormError(null);
    setWait(RESEND_SECONDS);
    try { await authService.forgotPassword(identifier); } catch (e) { setFormError(errorMessage(e)); }
  }

  async function onSubmit(v: ResetValues) {
    setFormError(null);
    try { await authService.resetPassword(identifier, v); router.replace('/login?reset=1'); }
    catch (e) { if (!applyApiErrors(e, setError)) setFormError(errorMessage(e)); }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-5">
      <p role="status" className="rounded-xl bg-blue-50 px-4 py-3 text-sm text-blue-900">
        {t.rich('sent', { identifier, b: (c) => <strong className="break-all">{c}</strong> })}
      </p>
      {formError && <FormAlert>{formError}</FormAlert>}
      <Field label={t('code')} inputMode="numeric" autoComplete="one-time-code" maxLength={6} error={errors.code?.message} {...register('code')} />
      <PasswordField label={t('newPassword')} autoComplete="new-password" hint={tr('passwordHint')} error={errors.newPassword?.message} {...register('newPassword')} />
      <PasswordField label={t('confirm')} autoComplete="new-password" error={errors.confirmPassword?.message} {...register('confirmPassword')} />
      <Button type="submit" size="lg" className="w-full" loading={isSubmitting}>{t('submit')}</Button>
      <div className="space-y-2 text-sm text-ink-muted">
        <p>{t.rich('noCode', { bot: (c) => <a href={`https://t.me/${TELEGRAM_BOT}`} target="_blank" rel="noopener noreferrer" className={link}>{c}</a>, b: (c) => <strong>{c}</strong> })}</p>
        <p className="flex flex-wrap gap-x-5 gap-y-2">
          <button type="button" onClick={resend} disabled={wait > 0} className="font-semibold text-blue-700 underline underline-offset-2 disabled:text-ink-muted disabled:no-underline">{wait > 0 ? t('resendIn', { seconds: wait }) : t('resend')}</button>
          <button type="button" onClick={onBack} className={link}>{t('another')}</button>
        </p>
      </div>
    </form>
  );
}
