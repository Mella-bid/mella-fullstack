'use client';

import { MailCheck } from 'lucide-react';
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
  const { setUser } = useAuth();
  const toast = useToast();
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState<'send' | 'verify' | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function send() {
    setBusy('send'); setError(null);
    try { await profileService.sendEmailCode(); setSent(true); toast.success('Code sent. Check your spam folder too.'); }
    catch (e) {
      setError(errorMessage(e));
      if (e instanceof ApiError && e.code === 'TOO_MANY_CODES') setSent(true); // an earlier code may still work
    } finally { setBusy(null); }
  }
  async function verify(e: React.FormEvent) {
    e.preventDefault();
    if (!/^[0-9]{6}$/.test(code.trim())) { setError('Enter the 6-digit code.'); return; }
    setBusy('verify'); setError(null);
    try { setUser(await profileService.verifyEmail(code.trim())); toast.success('Email verified.'); onVerified?.(); }
    catch (err) { setError(errorMessage(err)); } finally { setBusy(null); }
  }

  return (
    <div className="space-y-3">
      {error && <FormAlert>{error}</FormAlert>}
      {sent ? (
        <form onSubmit={verify} noValidate className="space-y-3">
          <Field label={`Code sent to ${user.email}`} inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value)} />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" loading={busy === 'verify'}>Verify</Button>
            <Button variant="ghost" onClick={send} loading={busy === 'send'}>Send a new code</Button>
          </div>
        </form>
      ) : (
        <Button variant="secondary" onClick={send} loading={busy === 'send'} leadingIcon={<MailCheck className="size-4" aria-hidden />}>Email me a code</Button>
      )}
    </div>
  );
}
