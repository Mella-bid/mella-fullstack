'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { Copy, Info, ShieldCheck, Smartphone } from 'lucide-react';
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
  reference: z.string().trim().min(1, 'Enter the transaction number from your Telebirr SMS.')
    .refine((v) => REF_RE.test(v.replace(/[\s-]/g, '').toUpperCase()), 'Use the letters and numbers exactly as in your Telebirr SMS.'),
  senderPhone: z.string().trim().min(1, 'Enter the phone number you paid from.')
    .refine((v) => /^\+[1-9]\d{7,14}$/.test(normalizePhone(v)), 'Enter a valid phone number, for example 0912 345 678.'),
  amount: z.coerce.number({ invalid_type_error: 'Enter the amount you sent.' }).positive('Enter the amount you sent.'),
  transactionDate: z.string().min(1, 'Enter when you made the transfer.')
    .refine((v) => new Date(v).getTime() <= Date.now() + 5 * 60_000, 'The transfer date cannot be in the future.'),
  note: z.string().max(500).optional(),
});
export type PaymentValues = z.infer<typeof paymentSchema>;

/** The official Telebirr details customers must pay to. */
export function TelebirrInstructions({ amount }: { amount: string | number }) {
  const { data, loading } = useFetch(() => auctionsService.instructions());
  const toast = useToast();
  if (loading && !data) return <Skeleton className="h-40" />;
  if (!data) return null;
  const copy = (v: string) => navigator.clipboard?.writeText(v).then(() => toast.success('Copied.'), () => undefined);
  return (
    <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-4">
      <p className="flex items-center gap-2 text-sm font-bold text-blue-900"><Smartphone className="size-4" aria-hidden />Pay through Telebirr</p>
      <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-3">
        <div><dt className="text-xs text-ink-muted">Amount to send</dt><dd className="font-display text-xl font-extrabold tabular">{etb(amount)}</dd></div>
        <div><dt className="text-xs text-ink-muted">Official Mella number</dt>
          <dd className="flex items-center gap-1.5 font-mono font-bold">{data.accountNumber}<button type="button" onClick={() => copy(data.accountNumber)} className="rounded p-1 text-ink-muted hover:bg-white" aria-label="Copy the Telebirr number"><Copy className="size-3.5" aria-hidden /></button></dd></div>
        <div><dt className="text-xs text-ink-muted">Account name</dt><dd className="font-semibold">{data.accountName}</dd></div>
      </dl>
      <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm text-ink-soft">{data.steps.map((s) => <li key={s}>{s}</li>)}</ol>
      {!data.configured && <p className="mt-3 rounded-lg bg-marigold-300/40 px-3 py-2 text-xs font-semibold text-[#7a5200]">The official payment number has not been published yet. Please wait before paying.</p>}
      <p className="mt-3 flex items-start gap-2 text-xs text-ink-muted"><ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-leaf-500" aria-hidden />Mella staff will never ask for your PIN. Questions? Call {data.supportPhone}.</p>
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
export function PaymentForm({ category, registrationId, auctionId, amount, onSubmitted, beforeSubmit, submitLabel = 'Submit for verification' }: Props) {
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
      toast.success('Payment submitted. Our finance team will verify it.');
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
      <Field label="Telebirr transaction number" placeholder="e.g. CHK1A2B3C4" autoComplete="off" spellCheck={false} className="font-mono uppercase" error={errors.reference?.message} {...register('reference')} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Phone number you paid from" inputMode="tel" autoComplete="tel" error={errors.senderPhone?.message} {...register('senderPhone')} />
        <Field label="Amount sent (ETB)" type="number" inputMode="decimal" step="0.01" min="1" error={errors.amount?.message} {...register('amount')} />
      </div>
      <Field label="Date and time of the transfer" type="datetime-local" error={errors.transactionDate?.message} {...register('transactionDate')} />
      <TextareaField label="Note for our finance team" optional rows={2} error={errors.note?.message} {...register('note')} />
      <p className="flex items-start gap-2 rounded-lg bg-paper px-3 py-2 text-xs text-ink-soft"><Info className="mt-0.5 size-3.5 shrink-0 text-blue-600" aria-hidden />Submitting this form does not confirm your payment. A person checks every transfer against Mella’s Telebirr statement. Each transaction number can only be used once.</p>
      <Button type="submit" loading={isSubmitting} className="w-full sm:w-auto">{submitLabel}</Button>
    </form>
  );
}
