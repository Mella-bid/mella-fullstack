'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { Camera, Check, Trash2 } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useRef, useState, useTransition } from 'react';
import { useForm } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { Field, PasswordField } from '@/components/ui/field';
import { Avatar, Badge, Card, CardHeader, FormAlert } from '@/components/ui/primitives';
import { useAuth } from '@/hooks/use-auth';
import { useDateFormat } from '@/hooks/use-date-format';
import { useToast } from '@/hooks/use-toast';
import { LOCALE_LABELS, routing, type AppLocale } from '@/i18n/routing';
import { writeLocaleCookie } from '@/lib/account-language';
import { applyApiErrors, errorMessage } from '@/lib/forms';
import { cn } from '@/lib/utils';
import {
  emailChangeSchema, phoneChangeSchema, profileSchema,
  type EmailChangeValues, type PhoneChangeValues, type ProfileValues,
} from '@/lib/validation';
import { profileService } from '@/services/profile';
import type { User } from '@/types';

const MAX_AVATAR = 2 * 1024 * 1024;
const AVATAR_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

export function ProfileSettings() {
  const { user } = useAuth();
  if (!user) return null;
  return (
    <>
      <AvatarCard user={user} />
      <DetailsCard user={user} />
      <LanguageCard />
      <EmailCard user={user} />
      <PhoneCard user={user} />
      <AccountCard user={user} />
    </>
  );
}

function AvatarCard({ user }: { user: User }) {
  const t = useTranslations('dash.profile');
  const { setUser } = useAuth();
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<'upload' | 'remove' | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function onFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    if (!AVATAR_TYPES.includes(file.type)) return setError(t('avatarType'));
    if (file.size > MAX_AVATAR) return setError(t('avatarSize'));
    setBusy('upload');
    try { setUser(await profileService.uploadAvatar(file)); toast.success(t('avatarUpdated')); }
    catch (e) { setError(errorMessage(e)); }
    finally { setBusy(null); if (input.current) input.current.value = ''; }
  }

  async function remove() {
    setBusy('remove'); setError(null);
    try { setUser(await profileService.removeAvatar()); toast.success(t('avatarRemoved')); }
    catch (e) { setError(errorMessage(e)); }
    finally { setBusy(null); }
  }

  return (
    <Card>
      <CardHeader title={t('avatarTitle')} description={t('avatarDescription')} />
      <div className="flex flex-wrap items-center gap-6 p-5 sm:p-6">
        <Avatar name={user.fullName} src={user.avatarUrl} size={88} />
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <input ref={input} type="file" accept={AVATAR_TYPES.join(',')} className="sr-only" id="avatar-input" aria-label={t('avatarChoose')} onChange={(e) => onFile(e.target.files?.[0])} />
            <Button variant="secondary" onClick={() => input.current?.click()} loading={busy === 'upload'} leadingIcon={<Camera className="size-4" aria-hidden />}>{user.avatarUrl ? t('avatarChange') : t('avatarUpload')}</Button>
            {user.avatarUrl && <Button variant="dangerOutline" onClick={remove} loading={busy === 'remove'} leadingIcon={<Trash2 className="size-4" aria-hidden />}>{t('remove')}</Button>}
          </div>
          {error && <p role="alert" className="text-sm font-medium text-coral-700">{error}</p>}
        </div>
      </div>
    </Card>
  );
}

function DetailsCard({ user }: { user: User }) {
  const t = useTranslations('dash.profile');
  const { setUser } = useAuth();
  const toast = useToast();
  const [formError, setFormError] = useState<string | null>(null);
  const { register, handleSubmit, setError, reset, formState: { errors, isSubmitting, isDirty } } = useForm<ProfileValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: { fullName: user.fullName, telegramUsername: user.telegramUsername ?? '' },
  });

  async function onSubmit(v: ProfileValues) {
    setFormError(null);
    try {
      const updated = await profileService.update(v);
      setUser(updated);
      reset({ fullName: updated.fullName, telegramUsername: updated.telegramUsername ?? '' });
      toast.success(t('saved'));
    } catch (e) { if (!applyApiErrors(e, setError)) setFormError(errorMessage(e)); }
  }

  return (
    <Card>
      <CardHeader title={t('personalTitle')} />
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-5 p-5 sm:p-6">
        {formError && <FormAlert>{formError}</FormAlert>}
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label={t('fullName')} autoComplete="name" error={errors.fullName?.message} {...register('fullName')} />
          <Field label={t('telegram')} optional placeholder="@yourname" autoCapitalize="none" spellCheck={false} hint={t('telegramHint')} error={errors.telegramUsername?.message} {...register('telegramUsername')} />
        </div>
        <div className="flex justify-end"><Button type="submit" loading={isSubmitting} disabled={!isDirty}>{t('saveChanges')}</Button></div>
      </form>
    </Card>
  );
}

/** The account's language: used for the dashboard, notifications and the site on every device. */
function LanguageCard() {
  const t = useTranslations('dash.profile');
  const locale = useLocale() as AppLocale;
  const router = useRouter();
  const { setUser } = useAuth();
  const toast = useToast();
  const [pending, startTransition] = useTransition();
  const [saving, setSaving] = useState<AppLocale | null>(null);

  async function choose(l: AppLocale) {
    if (l === locale) return;
    setSaving(l);
    try {
      setUser(await profileService.update({ preferredLanguage: l }));
      writeLocaleCookie(l);
      startTransition(() => router.refresh());
      toast.success(t('languageSaved', { language: LOCALE_LABELS[l].native }));
    } catch (e) { toast.error(errorMessage(e)); }
    finally { setSaving(null); }
  }

  return (
    <Card>
      <CardHeader title={t('languageTitle')} description={t('languageDescription')} />
      <div role="radiogroup" aria-label={t('languageTitle')} className="grid gap-2 p-5 sm:grid-cols-4 sm:p-6">
        {routing.locales.map((l) => {
          const active = l === locale;
          return (
            <button key={l} type="button" role="radio" aria-checked={active} lang={l} disabled={!!saving || pending} onClick={() => choose(l)}
              className={cn('flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left font-semibold transition-colors disabled:opacity-60',
                active ? 'border-blue-600 bg-blue-50 text-blue-800' : 'border-line-strong hover:border-blue-300')}>
              {LOCALE_LABELS[l].native}
              {active && <Check className="size-4" aria-hidden />}
            </button>
          );
        })}
      </div>
    </Card>
  );
}

function EmailCard({ user }: { user: User }) {
  const t = useTranslations('dash.profile');
  const tc = useTranslations('dash.common');
  const { setUser } = useAuth();
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const { register, handleSubmit, setError, reset, formState: { errors, isSubmitting } } = useForm<EmailChangeValues>({
    resolver: zodResolver(emailChangeSchema),
    defaultValues: { newEmail: '', currentPassword: '' },
  });

  async function onSubmit(v: EmailChangeValues) {
    setFormError(null);
    try {
      setUser(await profileService.changeEmail(v));
      toast.success(t('emailUpdated'));
      reset(); setEditing(false);
    } catch (e) { if (!applyApiErrors(e, setError)) setFormError(errorMessage(e)); }
  }

  return (
    <Card>
      <CardHeader title={t('emailTitle')} description={t('emailDescription')} action={!editing && <Button variant="secondary" size="sm" onClick={() => setEditing(true)}>{t('change')}</Button>} />
      <div className="p-5 sm:p-6">
        <p className="flex flex-wrap items-center gap-2 font-semibold">{user.email}{!user.emailVerified && <Badge tone="neutral">{t('notVerified')}</Badge>}</p>
        {editing && (
          <form onSubmit={handleSubmit(onSubmit)} noValidate className="mt-5 space-y-5 border-t border-line pt-5">
            {formError && <FormAlert>{formError}</FormAlert>}
            <div className="grid gap-5 sm:grid-cols-2">
              <Field label={t('newEmail')} type="email" autoComplete="email" autoCapitalize="none" error={errors.newEmail?.message} {...register('newEmail')} />
              <PasswordField label={t('currentPassword')} autoComplete="current-password" hint={t('confirmHint')} error={errors.currentPassword?.message} {...register('currentPassword')} />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => { reset(); setEditing(false); setFormError(null); }}>{tc('cancel')}</Button>
              <Button type="submit" loading={isSubmitting}>{t('updateEmail')}</Button>
            </div>
          </form>
        )}
      </div>
    </Card>
  );
}

function PhoneCard({ user }: { user: User }) {
  const t = useTranslations('dash.profile');
  const tc = useTranslations('dash.common');
  const { setUser } = useAuth();
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const { register, handleSubmit, setError, reset, formState: { errors, isSubmitting } } = useForm<PhoneChangeValues>({
    resolver: zodResolver(phoneChangeSchema),
    defaultValues: { newPhone: '', currentPassword: '' },
  });

  async function onSubmit(v: PhoneChangeValues) {
    setFormError(null);
    try {
      setUser(await profileService.changePhone(v));
      toast.success(t('phoneUpdated'));
      reset(); setEditing(false);
    } catch (e) { if (!applyApiErrors(e, setError)) setFormError(errorMessage(e)); }
  }

  return (
    <Card>
      <CardHeader title={t('phoneTitle')} description={t('phoneDescription')} action={!editing && <Button variant="secondary" size="sm" onClick={() => setEditing(true)}>{t('change')}</Button>} />
      <div className="p-5 sm:p-6">
        <p className="flex flex-wrap items-center gap-2 font-semibold tabular">{user.phone}{!user.phoneVerified && <Badge tone="neutral">{t('notVerified')}</Badge>}</p>
        {editing && (
          <form onSubmit={handleSubmit(onSubmit)} noValidate className="mt-5 space-y-5 border-t border-line pt-5">
            {formError && <FormAlert>{formError}</FormAlert>}
            <div className="grid gap-5 sm:grid-cols-2">
              <Field label={t('newPhone')} type="tel" inputMode="tel" autoComplete="tel" placeholder="0912 345 678" error={errors.newPhone?.message} {...register('newPhone')} />
              <PasswordField label={t('currentPassword')} autoComplete="current-password" hint={t('confirmHint')} error={errors.currentPassword?.message} {...register('currentPassword')} />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => { reset(); setEditing(false); setFormError(null); }}>{tc('cancel')}</Button>
              <Button type="submit" loading={isSubmitting}>{t('updatePhone')}</Button>
            </div>
          </form>
        )}
      </div>
    </Card>
  );
}

function AccountCard({ user }: { user: User }) {
  const t = useTranslations('dash.profile');
  const fmt = useDateFormat();
  return (
    <Card>
      <CardHeader title={t('accountTitle')} />
      <dl className="grid gap-5 p-5 text-sm sm:grid-cols-3 sm:p-6">
        <div><dt className="text-ink-muted">{t('status')}</dt><dd className="mt-1"><Badge tone={user.status === 'ACTIVE' ? 'leaf' : 'coral'}>{user.status === 'ACTIVE' ? t('active') : user.status.toLowerCase()}</Badge></dd></div>
        <div><dt className="text-ink-muted">{t('memberSince')}</dt><dd className="mt-1 font-semibold">{fmt.date(user.createdAt)}</dd></div>
        <div><dt className="text-ink-muted">{t('accountType')}</dt><dd className="mt-1 font-semibold">{user.roles.includes('CUSTOMER') ? t('customer') : user.roles.join(', ')}</dd></div>
      </dl>
    </Card>
  );
}
