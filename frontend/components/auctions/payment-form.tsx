'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { ChevronDown, Copy, CreditCard, Info, Lock, ShieldCheck, Smartphone } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { TextareaField } from '@/components/ui/form-controls';
import { FormAlert, Skeleton } from '@/components/ui/primitives';
import { useAuth } from '@/hooks/use-auth';
import { useFetch } from '@/hooks/use-fetch';
import { useToast } from '@/hooks/use-toast';
import { applyApiErrors, errorMessage } from '@/lib/forms';
import { etb, toLocalInput } from '@/lib/format';
import { normalizePhone } from '@/lib/validation';
import { auctionsService, paymentsService, type PaymentSubmission } from '@/services/auctions';

const REF_RE = /^[A-Z0-9]{6,40}$/;

export const paymentSchema = z.object({
  reference: z.string().trim().min(1, 'validation.referenceRequired')
    .refine((v) => REF_RE.test(v.replace(/[\s-]/g, '').toUpperCase()), 'validation.referenceFormat'),
  senderPhone: z.string().trim().min(1, 'validation.senderPhoneRequired')
    .refine((v) => /^\+[1-9]\d{7,14}$/.test(normalizePhone(v)), 'validation.phoneInvalid'),
  amount: z.coerce.number({ invalid_type_error: 'validation.amountRequired' }).positive('validation.amountRequired'),
  transactionDate: z.string().min(1, 'validation.transferDateRequired')
    .refine((v) => new Date(v).getTime() <= Date.now() + 5 * 60_000, 'validation.transferDateFuture'),
  note: z.string().max(500).optional(),
});
export type PaymentValues = z.infer<typeof paymentSchema>;

/** The official Telebirr details customers must pay to. */
export function TelebirrInstructions({ amount }: { amount: string | number }) {
  const t = useTranslations('room.telebirr');
  const { data, loading } = useFetch(() => auctionsService.instructions());
  const toast = useToast();
  if (loading && !data) return <Skeleton className="h-40" />;
  if (!data) return null;
  const copy = (v: string) => navigator.clipboard?.writeText(v).then(() => toast.success(t('copied')), () => undefined);
  return (
    <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-4">
      <p className="flex items-center gap-2 text-sm font-bold text-blue-900"><Smartphone className="size-4" aria-hidden />{t('title')}</p>
      <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-3">
        <div><dt className="text-xs text-ink-muted">{t('amount')}</dt><dd className="font-display text-xl font-extrabold tabular">{etb(amount)}</dd></div>
        <div><dt className="text-xs text-ink-muted">{t('number')}</dt>
          <dd className="flex items-center gap-1.5 font-mono font-bold">{data.accountNumber}<button type="button" onClick={() => copy(data.accountNumber)} className="rounded p-1 text-ink-muted hover:bg-white" aria-label={t('copy')}><Copy className="size-3.5" aria-hidden /></button></dd></div>
        <div><dt className="text-xs text-ink-muted">{t('accountName')}</dt><dd className="font-semibold">{data.accountName}</dd></div>
      </dl>
      <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm text-ink-soft">{data.steps.map((s) => <li key={s}>{s}</li>)}</ol>
      {!data.configured && <p className="mt-3 rounded-lg bg-marigold-300/40 px-3 py-2 text-xs font-semibold text-[#7a5200]">{t('notConfigured')}</p>}
      <p className="mt-3 flex items-start gap-2 text-xs text-ink-muted"><ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-leaf-500" aria-hidden />{t('pin', { phone: data.supportPhone })}</p>
    </div>
  );
}

interface Props {
  category: PaymentSubmission['category'];
  registrationId?: string;
  auctionId?: string;
  amount: string;
  onSubmitted: () => void;
  /** Runs first and returns the registration id (used to register and pay in one step). */
  beforeSubmit?: () => Promise<string>;
  submitLabel?: string;
}

/** Submits a Telebirr transaction for manual verification. Submitting never confirms a payment by itself. */
export function PaymentForm({ category, registrationId, auctionId, amount, onSubmitted, beforeSubmit, submitLabel }: Props) {
  const t = useTranslations('room.paymentForm');
  const { user } = useAuth();
  const toast = useToast();
  const [formError, setFormError] = useState<string | null>(null);
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm<PaymentValues>({
    resolver: zodResolver(paymentSchema),
    defaultValues: { reference: '', senderPhone: user?.phone ?? '', amount: Number(amount), transactionDate: toLocalInput(new Date().toISOString()), note: '' },
  });

  async function onSubmit(v: PaymentValues) {
    setFormError(null);
    let regId = registrationId;
    try {
      if (beforeSubmit) regId = await beforeSubmit();
    } catch (e) { setFormError(errorMessage(e)); return; }
    try {
      await paymentsService.submit({
        category, registrationId: regId, auctionId, reference: v.reference, senderPhone: normalizePhone(v.senderPhone), amount: v.amount,
        transactionDate: new Date(v.transactionDate).toISOString(), note: v.note || undefined,
      });
      toast.success(t('submitted'));
      onSubmitted();
    } catch (e) {
      if (!applyApiErrors(e, setError, { submittedAmount: 'amount' })) setFormError(errorMessage(e));
      // Registered but the payment was refused: refresh so the page shows the registration.
      if (beforeSubmit) onSubmitted();
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
      {formError && <FormAlert>{formError}</FormAlert>}
      <Field label={t('reference')} placeholder={t('referencePlaceholder')} autoComplete="off" spellCheck={false} className="font-mono uppercase" error={errors.reference?.message} {...register('reference')} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('senderPhone')} inputMode="tel" autoComplete="tel" error={errors.senderPhone?.message} {...register('senderPhone')} />
        <Field label={t('amount')} type="number" inputMode="decimal" step="0.01" min="1" error={errors.amount?.message} {...register('amount')} />
      </div>
      <Field label={t('date')} type="datetime-local" error={errors.transactionDate?.message} {...register('transactionDate')} />
      <TextareaField label={t('note')} optional rows={2} error={errors.note?.message} {...register('note')} />
      <p className="flex items-start gap-2 rounded-lg bg-paper px-3 py-2 text-xs text-ink-soft"><Info className="mt-0.5 size-3.5 shrink-0 text-blue-600" aria-hidden />{t('disclaimer')}</p>
      <Button type="submit" loading={isSubmitting} className="w-full sm:w-auto">{submitLabel ?? t('submit')}</Button>
    </form>
  );
}

/**
 * How a customer pays: online through Chapa when it is switched on (confirmed automatically), with
 * the manual Telebirr transfer kept as a fallback. Without Chapa, only the Telebirr form shows.
 */
export function PayOptions(props: Props) {
  const t = useTranslations('room.payOnline');
  const { data: methods, loading } = useFetch(() => paymentsService.methods());
  const [manual, setManual] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (loading && !methods) return <Skeleton className="h-40" />;
  const telebirr = <><TelebirrInstructions amount={props.amount} /><PaymentForm {...props} /></>;
  if (!methods?.chapa) return telebirr;

  async function payOnline() {
    setError(null);
    setBusy(true);
    let regId = props.registrationId;
    try {
      if (props.beforeSubmit) regId = await props.beforeSubmit();
      const r = await paymentsService.startChapa({ category: props.category, registrationId: regId, auctionId: props.auctionId });
      window.location.assign(r.checkoutUrl);
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
      // Registered but checkout could not start: refresh so the page shows the registration.
      if (props.beforeSubmit) props.onSubmitted();
    }
  }

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-4">
        <p className="flex items-center gap-2 text-sm font-bold text-blue-900"><CreditCard className="size-4" aria-hidden />{t('title')}</p>
        <p className="mt-1 text-sm text-ink-soft">{t('body')}</p>
        <p className="mt-3 font-display text-2xl font-extrabold tabular">{etb(props.amount)}</p>
        {methods.chapaTestMode && <p className="mt-2 rounded-lg bg-marigold-300/40 px-3 py-2 text-xs font-semibold text-[#7a5200]">{t('testMode')}</p>}
        {error && <div className="mt-3"><FormAlert>{error}</FormAlert></div>}
        <Button size="lg" className="mt-4 w-full" onClick={payOnline} loading={busy} leadingIcon={<Lock className="size-4" aria-hidden />}>{t('button', { amount: etb(props.amount) })}</Button>
        <p className="mt-2 flex items-start gap-2 text-xs text-ink-muted"><ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-leaf-500" aria-hidden />{t('secure')}</p>
      </div>
      <button type="button" onClick={() => setManual((m) => !m)} aria-expanded={manual} className="flex items-center gap-1.5 text-sm font-semibold text-blue-700 hover:underline">
        <ChevronDown className={`size-4 transition-transform ${manual ? 'rotate-180' : ''}`} aria-hidden />{t('manual')}
      </button>
      {manual && <div className="space-y-5">{telebirr}</div>}
    </div>
  );
}
