'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { Camera, Trash2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { Field, PasswordField } from '@/components/ui/field';
import { Avatar, Badge, Card, CardHeader, FormAlert } from '@/components/ui/primitives';
import { useAuth } from '@/hooks/use-auth';
import { useToast } from '@/hooks/use-toast';
import { applyApiErrors, errorMessage } from '@/lib/forms';
import { formatDate } from '@/lib/utils';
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
      <EmailCard user={user} />
      <PhoneCard user={user} />
      <AccountCard user={user} />
    </>
  );
}

function AvatarCard({ user }: { user: User }) {
  const { setUser } = useAuth();
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<'upload' | 'remove' | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function onFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    if (!AVATAR_TYPES.includes(file.type)) return setError('Use a JPEG, PNG or WebP image.');
    if (file.size > MAX_AVATAR) return setError('Choose an image under 2 MB.');
    setBusy('upload');
    try { setUser(await profileService.uploadAvatar(file)); toast.success('Profile picture updated.'); }
    catch (e) { setError(errorMessage(e)); }
    finally { setBusy(null); if (input.current) input.current.value = ''; }
  }

  async function remove() {
    setBusy('remove'); setError(null);
    try { setUser(await profileService.removeAvatar()); toast.success('Profile picture removed.'); }
    catch (e) { setError(errorMessage(e)); }
    finally { setBusy(null); }
  }

  return (
    <Card>
      <CardHeader title="Profile picture" description="Only you can see your picture. JPEG, PNG or WebP, up to 2 MB." />
      <div className="flex flex-wrap items-center gap-6 p-5 sm:p-6">
        <Avatar name={user.fullName} src={user.avatarUrl} size={88} />
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <input ref={input} type="file" accept={AVATAR_TYPES.join(',')} className="sr-only" id="avatar-input" aria-label="Choose a profile picture" onChange={(e) => onFile(e.target.files?.[0])} />
            <Button variant="secondary" onClick={() => input.current?.click()} loading={busy === 'upload'} leadingIcon={<Camera className="size-4" aria-hidden />}>{user.avatarUrl ? 'Change picture' : 'Upload picture'}</Button>
            {user.avatarUrl && <Button variant="dangerOutline" onClick={remove} loading={busy === 'remove'} leadingIcon={<Trash2 className="size-4" aria-hidden />}>Remove</Button>}
          </div>
          {error && <p role="alert" className="text-sm font-medium text-coral-700">{error}</p>}
        </div>
      </div>
    </Card>
  );
}

function DetailsCard({ user }: { user: User }) {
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
      toast.success('Profile saved.');
    } catch (e) { if (!applyApiErrors(e, setError)) setFormError(errorMessage(e)); }
  }

  return (
    <Card>
      <CardHeader title="Personal information" />
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-5 p-5 sm:p-6">
        {formError && <FormAlert>{formError}</FormAlert>}
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Full name" autoComplete="name" error={errors.fullName?.message} {...register('fullName')} />
          <Field label="Telegram username" optional placeholder="@yourname" autoCapitalize="none" spellCheck={false} hint="You can also use it to sign in." error={errors.telegramUsername?.message} {...register('telegramUsername')} />
        </div>
        <div className="flex justify-end"><Button type="submit" loading={isSubmitting} disabled={!isDirty}>Save changes</Button></div>
      </form>
    </Card>
  );
}

function EmailCard({ user }: { user: User }) {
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
      toast.success('Email address updated.');
      reset(); setEditing(false);
    } catch (e) { if (!applyApiErrors(e, setError)) setFormError(errorMessage(e)); }
  }

  return (
    <Card>
      <CardHeader title="Email address" description="Used to sign in and to contact you about your account." action={!editing && <Button variant="secondary" size="sm" onClick={() => setEditing(true)}>Change</Button>} />
      <div className="p-5 sm:p-6">
        <p className="flex flex-wrap items-center gap-2 font-semibold">{user.email}{!user.emailVerified && <Badge tone="neutral">Not verified</Badge>}</p>
        {editing && (
          <form onSubmit={handleSubmit(onSubmit)} noValidate className="mt-5 space-y-5 border-t border-line pt-5">
            {formError && <FormAlert>{formError}</FormAlert>}
            <div className="grid gap-5 sm:grid-cols-2">
              <Field label="New email address" type="email" autoComplete="email" autoCapitalize="none" error={errors.newEmail?.message} {...register('newEmail')} />
              <PasswordField label="Current password" autoComplete="current-password" hint="We ask for it to confirm it’s you." error={errors.currentPassword?.message} {...register('currentPassword')} />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => { reset(); setEditing(false); setFormError(null); }}>Cancel</Button>
              <Button type="submit" loading={isSubmitting}>Update email</Button>
            </div>
          </form>
        )}
      </div>
    </Card>
  );
}

function PhoneCard({ user }: { user: User }) {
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
      toast.success('Phone number updated.');
      reset(); setEditing(false);
    } catch (e) { if (!applyApiErrors(e, setError)) setFormError(errorMessage(e)); }
  }

  return (
    <Card>
      <CardHeader title="Phone number" description="Used to sign in and, later, to verify your payments." action={!editing && <Button variant="secondary" size="sm" onClick={() => setEditing(true)}>Change</Button>} />
      <div className="p-5 sm:p-6">
        <p className="flex flex-wrap items-center gap-2 font-semibold tabular">{user.phone}{!user.phoneVerified && <Badge tone="neutral">Not verified</Badge>}</p>
        {editing && (
          <form onSubmit={handleSubmit(onSubmit)} noValidate className="mt-5 space-y-5 border-t border-line pt-5">
            {formError && <FormAlert>{formError}</FormAlert>}
            <div className="grid gap-5 sm:grid-cols-2">
              <Field label="New phone number" type="tel" inputMode="tel" autoComplete="tel" placeholder="0912 345 678" error={errors.newPhone?.message} {...register('newPhone')} />
              <PasswordField label="Current password" autoComplete="current-password" hint="We ask for it to confirm it’s you." error={errors.currentPassword?.message} {...register('currentPassword')} />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => { reset(); setEditing(false); setFormError(null); }}>Cancel</Button>
              <Button type="submit" loading={isSubmitting}>Update phone number</Button>
            </div>
          </form>
        )}
      </div>
    </Card>
  );
}

function AccountCard({ user }: { user: User }) {
  return (
    <Card>
      <CardHeader title="Account" />
      <dl className="grid gap-5 p-5 text-sm sm:grid-cols-3 sm:p-6">
        <div><dt className="text-ink-muted">Status</dt><dd className="mt-1"><Badge tone={user.status === 'ACTIVE' ? 'leaf' : 'coral'}>{user.status === 'ACTIVE' ? 'Active' : user.status.toLowerCase()}</Badge></dd></div>
        <div><dt className="text-ink-muted">Member since</dt><dd className="mt-1 font-semibold">{formatDate(user.createdAt)}</dd></div>
        <div><dt className="text-ink-muted">Account type</dt><dd className="mt-1 font-semibold">{user.roles.includes('CUSTOMER') ? 'Customer' : user.roles.join(', ')}</dd></div>
      </dl>
    </Card>
  );
}
