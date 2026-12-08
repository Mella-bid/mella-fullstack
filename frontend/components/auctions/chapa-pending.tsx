'use client';

import { Hourglass } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { errorMessage } from '@/lib/forms';
import { useChapaFailureText } from '@/components/dashboard/chapa-return';
import { paymentsService } from '@/services/auctions';

/** An online checkout was started but not confirmed yet: let the customer check it again. */
export function ChapaPending({ txRef, onSettled }: { txRef: string; onSettled: () => void }) {
  const t = useTranslations('room.payOnline');
  const toast = useToast();
  const failureText = useChapaFailureText();
  const [busy, setBusy] = useState(false);
  const [waiting, setWaiting] = useState(false);

  async function check() {
    setBusy(true);
    try {
      const r = await paymentsService.checkChapa(txRef);
      setWaiting(r.status === 'AWAITING_PAYMENT');
      // It did not go through: say why before the page swaps back to the payment options.
      if (r.status === 'EXPIRED') toast.error(failureText(r.failure ?? { kind: 'FAILED', reason: null })!);
      onSettled();
    } catch (e) { toast.error(errorMessage(e)); } finally { setBusy(false); }
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-paper px-4 py-3 text-sm">
      <p className="flex items-start gap-2 text-ink-soft"><Hourglass className="mt-0.5 size-4 shrink-0 text-blue-600" aria-hidden /><span>{t('pending')}{waiting && <span className="mt-1 block font-semibold text-ink">{t('stillWaiting')}</span>}</span></p>
      <Button size="sm" variant="secondary" onClick={check} loading={busy}>{t('checkNow')}</Button>
    </div>
  );
}
