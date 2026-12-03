'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { Field, PasswordField } from '@/components/ui/field';
import { FormAlert } from '@/components/ui/primitives';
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
      <Field label="Email or phone number" autoComplete="username" autoCapitalize="none" spellCheck={false} placeholder="you@example.com" error={errors.identifier?.message} {...register('identifier')} />
      <Button type="submit" size="lg" className="w-full" loading={isSubmitting}>Send code</Button>
      <p className="text-sm text-ink-muted">Can’t use either? <a href={`mailto:${SUPPORT_EMAIL}`} className={link}>Contact support</a>. Mella staff: ask your administrator to reset your password.</p>
    </form>
  );
}

function ResetStep({ identifier, onBack }: { identifier: string; onBack: () => void }) {
  const router = useRouter();
  const [formError, setFormError] = useState<string | null>(null);
  const [wait, setWait] = useState(RESEND_SECONDS);
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm<ResetValues>({
    resolver: zodResolver(resetSchema), defaultValues: { code: '', newPassword: '', confirmPassword: '' },
  });

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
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
        If <strong className="break-all">{identifier}</strong> has a Mella account, a code is on its way to its linked Telegram or email. It works for 10 minutes.
      </p>
      {formError && <FormAlert>{formError}</FormAlert>}
      <Field label="6-digit code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} error={errors.code?.message} {...register('code')} />
      <PasswordField label="New password" autoComplete="new-password" hint="At least 10 characters, with a letter and a number." error={errors.newPassword?.message} {...register('newPassword')} />
      <PasswordField label="Confirm new password" autoComplete="new-password" error={errors.confirmPassword?.message} {...register('confirmPassword')} />
      <Button type="submit" size="lg" className="w-full" loading={isSubmitting}>Change password</Button>
      <div className="space-y-2 text-sm text-ink-muted">
        <p>No code? Check your spam folder. For Telegram, open <a href={`https://t.me/${TELEGRAM_BOT}`} target="_blank" rel="noopener noreferrer" className={link}>@{TELEGRAM_BOT}</a>, press <strong>Start</strong>, then send a new code. You can ask for up to 5 a day.</p>
        <p className="flex flex-wrap gap-x-5 gap-y-2">
          <button type="button" onClick={resend} disabled={wait > 0} className="font-semibold text-blue-700 underline underline-offset-2 disabled:text-ink-muted disabled:no-underline">{wait > 0 ? `Send a new code in ${wait}s` : 'Send a new code'}</button>
          <button type="button" onClick={onBack} className={link}>Use another email or phone</button>
        </p>
      </div>
    </form>
  );
}
