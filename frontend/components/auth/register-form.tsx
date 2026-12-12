'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { BadgeCheck, Send, Smartphone } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useTelegramSession } from '@/components/telegram/telegram-account';
import { Button } from '@/components/ui/button';
import { Checkbox, Field, PasswordField } from '@/components/ui/field';
import { FormAlert } from '@/components/ui/primitives';
import { useAuth } from '@/hooks/use-auth';
import { Link } from '@/i18n/navigation';
import { applyApiErrors, errorMessage } from '@/lib/forms';
import { telegramPhone } from '@/lib/telegram';
import { askToSendMessages, haptic } from '@/lib/telegram-runtime';
import { connectTelegramStep } from '@/components/telegram/connect-telegram-step';
import { cn } from '@/lib/utils';
import { normalizePhone, passwordStrength, registerSchema, type RegisterValues } from '@/lib/validation';

const BAR = ['bg-coral-500', 'bg-coral-500', 'bg-marigold-500', 'bg-leaf-500', 'bg-leaf-500'];

/**
 * Sign-up. Inside the Telegram Mini App it also: fills in the name from Telegram, offers "Use my Telegram
 * phone number" (a number Telegram signs, so it counts as verified), and links the new account to Telegram,
 * so the next visit is one tap.
 */
export function RegisterForm({ next = '/dashboard' }: { next?: string }) {
  const t = useTranslations('auth.register');
  const ts = useTranslations('auth.strength');
  const locale = useLocale();
  const router = useRouter();
  const { register: signUp, status } = useAuth();
  const tg = useTelegramSession();
  const [formError, setFormError] = useState<string | null>(null);
  const [shared, setShared] = useState<{ phone: string; signed: string } | null>(null);
  const [phoneNote, setPhoneNote] = useState<string | null>(null);

  const { register, handleSubmit, setError, setValue, getValues, watch, formState: { errors, isSubmitting } } = useForm<RegisterValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: { fullName: '', email: '', phone: '', password: '', confirmPassword: '', acceptTerms: false },
  });
  const strength = passwordStrength(watch('password') ?? '');
  const phone = watch('phone');
  const phoneFromTelegram = !!shared && normalizePhone(phone ?? '') === shared.phone;

  // Someone already signed in has no business here. Not after this form's own sign-up, which picks its own next page.
  const signedUpHere = useRef(false);
  useEffect(() => { if (status === 'authenticated' && !signedUpHere.current) router.replace(next); }, [status, router, next]);

  // Inside Telegram: start from the name Telegram knows (they can still change it).
  useEffect(() => {
    if (!tg || getValues('fullName')) return;
    const u = tg.tg.initDataUnsafe?.user;
    const name = [u?.first_name, u?.last_name].filter(Boolean).join(' ').trim();
    if (name.length >= 2) setValue('fullName', name.slice(0, 80));
  }, [tg, getValues, setValue]);

  const canShareContact = !!tg?.tg.requestContact && (tg.tg.isVersionAtLeast?.('6.9') ?? false);

  function sharePhoneFromTelegram() {
    setPhoneNote(null);
    tg?.tg.requestContact?.((ok, result) => {
      const number = telegramPhone(result?.responseUnsafe?.contact?.phone_number);
      if (!ok || !number) { setPhoneNote(t(ok ? 'tgNoNumber' : 'tgDeclined')); return; }
      haptic.success();
      setValue('phone', number, { shouldValidate: true });
      // Only a signed answer can verify the number; older Telegram apps send just the number.
      if (result?.response) setShared({ phone: number, signed: result.response });
      else setPhoneNote(t('tgFilled'));
    });
  }

  async function onSubmit(values: RegisterValues) {
    setFormError(null);
    signedUpHere.current = true;
    try {
      // The account starts in the language the person signed up in.
      await signUp({ ...values, preferredLanguage: locale }, tg ? { initData: tg.initData, contact: phoneFromTelegram ? shared!.signed : undefined } : undefined);
      haptic.success();
      if (tg) askToSendMessages();
      // Signed up in a browser: offer Telegram right away (bid alerts, one-tap sign-in). Inside Telegram it is already linked.
      router.replace(tg ? next : connectTelegramStep(next));
    } catch (e) {
      signedUpHere.current = false;
      haptic.error();
      if (!applyApiErrors(e, setError)) setFormError(errorMessage(e));
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-5">
      {tg && (
        <p className="flex items-start gap-3 rounded-xl border border-[#229ED9]/30 bg-[#229ED9]/[0.07] px-4 py-3 text-sm">
          <Send className="mt-0.5 size-4 shrink-0 text-[#229ED9]" aria-hidden />
          <span>{tg.username ? t.rich('tgNamed', { username: tg.username, b: (c) => <strong>{c}</strong> }) : t('tg')}</span>
        </p>
      )}
      {formError && <FormAlert>{formError}</FormAlert>}
      <Field label={t('fullName')} autoComplete="name" error={errors.fullName?.message} {...register('fullName')} />
      <Field label={t('email')} type="email" autoComplete="email" inputMode="email" autoCapitalize="none" spellCheck={false} error={errors.email?.message} {...register('email')} />
      <div>
        <Field
          label={t('phone')} type="tel" autoComplete="tel" inputMode="tel" placeholder="0912 345 678"
          hint={phoneFromTelegram ? undefined : t('phoneHint')}
          error={errors.phone?.message} {...register('phone')}
        />
        {phoneFromTelegram && <p className="mt-1.5 flex items-center gap-1.5 text-sm font-semibold text-leaf-700"><BadgeCheck className="size-4" aria-hidden />{t('tgVerified')}</p>}
        {canShareContact && !phoneFromTelegram && (
          <button type="button" onClick={sharePhoneFromTelegram} className="mt-2 inline-flex items-center gap-2 rounded-lg border border-[#229ED9]/40 px-3 py-2 text-sm font-semibold text-[#1c8cc2] hover:bg-[#229ED9]/10">
            <Smartphone className="size-4" aria-hidden />{t('tgPhone')}
          </button>
        )}
        {phoneNote && <p className="mt-1.5 text-sm text-ink-soft">{phoneNote}</p>}
      </div>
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
