'use client';

import { MailCheck } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { FormAlert } from '@/components/ui/primitives';
import { useAuth } from '@/hooks/use-auth';
import { useToast } from '@/hooks/use-toast';
import { ApiError } from '@/lib/api';
import { errorMessage } from '@/lib/forms';
import { profileService } from '@/services/profile';
import type { User } from '@/types';

/** Emails a 6-digit code to the account's address and checks it. */
export function VerifyEmail({ user, onVerified }: { user: User; onVerified?: () => void }) {
  const t = useTranslations('auth.verify');
  const tv = useTranslations('validation');
  const { setUser } = useAuth();
  const toast = useToast();
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState<'send' | 'verify' | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function send() {
    setBusy('send'); setError(null);
    try { await profileService.sendEmailCode(); setSent(true); toast.success(t('sent')); }
    catch (e) {
      setError(errorMessage(e));
      if (e instanceof ApiError && e.code === 'TOO_MANY_CODES') setSent(true); // an earlier code may still work
    } finally { setBusy(null); }
  }
  async function verify(e: React.FormEvent) {
    e.preventDefault();
    if (!/^[0-9]{6}$/.test(code.trim())) { setError(tv('codeFormat')); return; }
    setBusy('verify'); setError(null);
    try { setUser(await profileService.verifyEmail(code.trim())); toast.success(t('done')); onVerified?.(); }
    catch (err) { setError(errorMessage(err)); } finally { setBusy(null); }
  }

  return (
    <div className="space-y-3">
      {error && <FormAlert>{error}</FormAlert>}
      {sent ? (
        <form onSubmit={verify} noValidate className="space-y-3">
          <Field label={t('codeSentTo', { email: user.email })} inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value)} />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" loading={busy === 'verify'}>{t('verify')}</Button>
            <Button variant="ghost" onClick={send} loading={busy === 'send'}>{t('resend')}</Button>
          </div>
        </form>
      ) : (
        <Button variant="secondary" onClick={send} loading={busy === 'send'} leadingIcon={<MailCheck className="size-4" aria-hidden />}>{t('emailMe')}</Button>
      )}
    </div>
  );
}
