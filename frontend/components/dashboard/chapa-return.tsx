'use client';

import { CheckCircle2, Hourglass, Loader2, XCircle } from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Button, buttonStyles } from '@/components/ui/button';
import { Card, FormAlert } from '@/components/ui/primitives';
import { errorMessage } from '@/lib/forms';
import { etb } from '@/lib/format';
import { paymentsService, type ChapaCheck } from '@/services/auctions';

const TX_REF = /^MEL[A-F0-9]{17}$/;
/** Chapa usually confirms within seconds; keep asking for a little while before showing "still processing". */
const ATTEMPTS = 6;
const INTERVAL_MS = 3000;

/**
 * The customer is back from Chapa's checkout. Arriving here proves nothing: the page asks the API,
 * which asks Chapa's verify endpoint, and shows what that says.
 */
export function ChapaReturn() {
  const t = useTranslations('dash.chapaReturn');
  const params = useSearchParams();
  const txRef = params.get('tx_ref') ?? params.get('trx_ref') ?? '';
  const valid = TX_REF.test(txRef);
  const [result, setResult] = useState<ChapaCheck | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(valid);
  const attempts = useRef(0);

  const check = useCallback(async () => {
    setChecking(true);
    setError(null);
    try {
      const r = await paymentsService.checkChapa(txRef);
      setResult(r);
      attempts.current += 1;
      if (r.status === 'AWAITING_PAYMENT' && attempts.current < ATTEMPTS) {
        setTimeout(() => void check(), INTERVAL_MS);
        return;
      }
    } catch (e) { setError(errorMessage(e)); }
    setChecking(false);
  }, [txRef]);

  useEffect(() => { if (valid) void check(); }, [valid, check]);

  const auctionHref = result?.auction ? `/dashboard/auctions/${result.auction.id}` : '/dashboard/auctions';
  const status = result?.status;
  let body: React.ReactNode;
  if (!valid) {
    body = <FormAlert>{t('unknown')}</FormAlert>;
  } else if (checking && (!status || status === 'AWAITING_PAYMENT')) {
    body = <State icon={<Loader2 className="size-10 animate-spin text-blue-600" aria-hidden />} title={t('checking')} text={t('checkingBody')} />;
  } else if (error && !result) {
    body = <><FormAlert>{error}</FormAlert><Button className="mt-4" onClick={() => { attempts.current = 0; void check(); }}>{t('tryAgain')}</Button></>;
  } else if (status === 'APPROVED') {
    body = <State icon={<CheckCircle2 className="size-10 text-leaf-500" aria-hidden />} title={t('paid')} text={t('paidBody', { amount: etb(result!.amount) })} />;
  } else if (status === 'PENDING_VERIFICATION' || status === 'UNDER_REVIEW' || status === 'INFO_REQUIRED') {
    body = <State icon={<Hourglass className="size-10 text-marigold-500" aria-hidden />} title={t('held')} text={t('heldBody')} />;
  } else if (status === 'AWAITING_PAYMENT') {
    body = (
      <>
        <State icon={<Hourglass className="size-10 text-blue-600" aria-hidden />} title={t('waiting')} text={t('waitingBody')} />
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <Button variant="secondary" onClick={() => { attempts.current = ATTEMPTS - 1; void check(); }}>{t('checkAgain')}</Button>
          {result?.checkoutUrl && <a href={result.checkoutUrl} className={buttonStyles('secondary')}>{t('continue')}</a>}
        </div>
      </>
    );
  } else {
    body = <State icon={<XCircle className="size-10 text-coral-500" aria-hidden />} title={t('failed')} text={t('failedBody')} />;
  }

  return (
    <Card className="mx-auto max-w-lg p-8 text-center">
      {body}
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <Link href={auctionHref} className={buttonStyles('primary')}>{t('backToAuction')}</Link>
        <Link href="/dashboard/payments" className={buttonStyles('secondary')}>{t('myPayments')}</Link>
      </div>
    </Card>
  );
}

function State({ icon, title, text }: { icon: React.ReactNode; title: string; text: string }) {
  return (
    <div className="flex flex-col items-center gap-3">
      {icon}
      <h1 className="font-display text-2xl font-extrabold">{title}</h1>
      <p className="text-sm text-ink-soft">{text}</p>
    </div>
  );
}
