'use client';

import { LotImage } from '@/components/ui/lot-image';
import { ArrowRight, Gavel, Receipt, RotateCcw } from 'lucide-react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { localizePath } from '@/i18n/routing';
import { useState } from 'react';
import { AuctionCatalogue } from '@/components/auctions/public-auctions';
import { PageHeader } from '@/components/dashboard/page-header';
import { Button, buttonStyles } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { SelectField, TextareaField } from '@/components/ui/form-controls';
import { Card, EmptyState, ErrorState, FormAlert, Skeleton } from '@/components/ui/primitives';
import { StatusBadge, useEnumLabel, useStatusLabel } from '@/components/ui/status';
import { useAuth } from '@/hooks/use-auth';
import { useDateFormat } from '@/hooks/use-date-format';
import { useFetch } from '@/hooks/use-fetch';
import { useToast } from '@/hooks/use-toast';
import { errorMessage } from '@/lib/forms';
import { etb } from '@/lib/format';
import { normalizePhone } from '@/lib/validation';
import { auctionsService, paymentsService } from '@/services/auctions';
import type { Payment } from '@/types/admin';

function fieldErrors(e: unknown) {
  const fe = (e as { fieldErrors?: Record<string, string[]> })?.fieldErrors;
  return fe ? Object.fromEntries(Object.entries(fe).map(([k, v]) => [k, v[0]])) : {};
}

// ------------------------------------------------------------------ my auctions

export function MyAuctions() {
  const t = useTranslations('dash.auctions');
  const locale = useLocale();
  const statusLabel = useStatusLabel();
  const { data, error, loading, reload } = useFetch(() => auctionsService.myRegistrations());
  const [browse, setBrowse] = useState(false);
  return (
    <>
      <PageHeader title={t('title')} description={t('description')} action={<Button variant={browse ? 'secondary' : 'primary'} onClick={() => setBrowse((b) => !b)}>{browse ? t('showMine') : t('browse')}</Button>} />
      {browse ? <AuctionCatalogue /> : (
        <Card>
          {loading && !data ? <div className="space-y-3 p-5"><Skeleton className="h-20" /><Skeleton className="h-20" /></div>
            : error && !data ? <ErrorState message={error} onRetry={reload} />
            : data && data.length === 0 ? (
              <EmptyState icon={<Gavel className="size-7" aria-hidden />} title={t('empty')}>
                <p>{t('emptyBody')}</p>
                <button type="button" onClick={() => setBrowse(true)} className={buttonStyles('primary', 'md', 'mt-4')}>{t('browse')}</button>
              </EmptyState>
            ) : (
              <ul className="divide-y divide-line">
                {data?.map((r) => {
                  const pay = r.payments[0];
                  const next = r.status === 'PENDING_PAYMENT'
                    ? pay && pay.status !== 'REJECTED' ? t('nextPayment', { status: statusLabel(pay.status, 'payment') }) : t('nextPay')
                    : r.status === 'APPROVED' ? (r.auction.status === 'LIVE' ? t('nextLive') : r.outcome === 'WON' ? t('nextWon') : r.outcome === 'LOST' || ['CLOSED', 'COMPLETED', 'CANCELLED'].includes(r.auction.status) ? t('nextEnded') : t('nextReady')) : statusLabel(r.status);
                  return (
                    <li key={r.id}>
                      <Link href={localizePath(`/auctions/${r.auction.id}`, locale)} className="flex items-center gap-4 px-5 py-4 hover:bg-paper sm:px-6">
                        <span className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-xl bg-paper-deep text-ink-muted">
                          <LotImage src={r.auction.coverImageUrl} loading="lazy" className="size-full object-cover" iconClassName="size-5" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="line-clamp-2 font-bold leading-snug">{r.auction.title}</span>
                          <span className="mt-1 flex flex-wrap items-center gap-2"><StatusBadge status={r.status} /><StatusBadge status={r.auction.status} /></span>
                          <span className="mt-1 block text-sm text-ink-soft">{next}</span>
                        </span>
                        <ArrowRight className="size-4 shrink-0 text-ink-muted" aria-hidden />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
        </Card>
      )}
    </>
  );
}

// ------------------------------------------------------------------ payments

function RespondDialog({ payment, onClose, onDone }: { payment: Payment | null; onClose: () => void; onDone: () => void }) {
  const t = useTranslations('dash.payments');
  const tc = useTranslations('dash.common');
  const toast = useToast();
  const [form, setForm] = useState({ reference: '', senderPhone: '', amount: '', response: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  if (!payment) return null;
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));
  async function submit() {
    if (!payment) return;
    setBusy(true); setErrors({});
    try {
      await paymentsService.update(payment.id, {
        reference: form.reference || undefined, senderPhone: form.senderPhone ? normalizePhone(form.senderPhone) : undefined,
        amount: form.amount ? Number(form.amount) : undefined, response: form.response,
      });
      toast.success(t('replySent'));
      onDone();
    } catch (e) { const fe = fieldErrors(e); setErrors(Object.keys(fe).length ? fe : { form: errorMessage(e) }); } finally { setBusy(false); }
  }
  return (
    <Dialog open onClose={onClose} title={t('replyTitle')} size="lg">
      <div className="space-y-4">
        <div className="rounded-xl bg-coral-50 p-4 text-sm text-coral-700"><p className="font-bold">{t('theirQuestion')}</p><p className="mt-1">{payment.infoRequest}</p></div>
        {errors.form && <FormAlert>{errors.form}</FormAlert>}
        <TextareaField label={t('yourAnswer')} rows={3} value={form.response} onChange={set('response')} error={errors.response} />
        <p className="text-sm font-semibold">{t('correctDetails')}</p>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label={t('transactionNumber')} placeholder={payment.reference} value={form.reference} onChange={set('reference')} error={errors.reference} className="font-mono uppercase" />
          <Field label={t('senderPhone')} placeholder={payment.senderPhone} value={form.senderPhone} onChange={set('senderPhone')} error={errors.senderPhone} />
          <Field label={t('amount')} type="number" placeholder={payment.submittedAmount} value={form.amount} onChange={set('amount')} error={errors.amount} />
        </div>
        <div className="flex justify-end gap-2"><Button variant="secondary" onClick={onClose}>{tc('cancel')}</Button><Button onClick={submit} loading={busy}>{t('sendReply')}</Button></div>
      </div>
    </Dialog>
  );
}

export function MyPayments() {
  const t = useTranslations('dash.payments');
  const fmt = useDateFormat();
  const statusLabel = useStatusLabel();
  const enumLabel = useEnumLabel();
  const { data, error, loading, reload } = useFetch(() => paymentsService.mine());
  const [respond, setRespond] = useState<Payment | null>(null);
  return (
    <>
      <PageHeader title={t('title')} description={t('description')} />
      <Card>
        {loading && !data ? <div className="space-y-3 p-5"><Skeleton className="h-16" /><Skeleton className="h-16" /></div>
          : error && !data ? <ErrorState message={error} onRetry={reload} />
          : data && data.length === 0 ? <EmptyState icon={<Receipt className="size-7" aria-hidden />} title={t('empty')}>{t('emptyBody')}</EmptyState>
          : (
            <ul className="divide-y divide-line">
              {data?.filter((p) => p.status !== 'EXPIRED').map((p) => (
                <li key={p.id} className="px-5 py-4 sm:px-6">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-bold">{enumLabel('paymentCategory', p.category)}{p.auction ? ` · ${p.auction.title}` : ''}</p>
                      <p className="mt-0.5 text-sm text-ink-soft"><span className="font-mono">{p.reference}</span> · {p.provider === 'CHAPA' ? t('paidOnline', { amount: etb(p.submittedAmount), method: p.paymentMethod ?? 'Chapa' }) : t('fromPhone', { amount: etb(p.submittedAmount), phone: p.senderPhone })} · {fmt.dateTime(p.transactionDate)}</p>
                    </div>
                    <StatusBadge status={p.status} context="payment" />
                  </div>
                  {p.status === 'AWAITING_PAYMENT' && p.checkoutUrl && (
                    <a href={p.checkoutUrl} className="mt-2 inline-block text-sm font-semibold text-blue-700 underline underline-offset-2">{t('continuePayment')}</a>
                  )}
                  {p.status === 'INFO_REQUIRED' && (
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-coral-50 px-4 py-3 text-sm text-coral-700">
                      <p><span className="font-bold">{t('infoNeeded')}</span> {p.infoRequest}</p>
                      <Button size="sm" onClick={() => setRespond(p)}>{t('reply')}</Button>
                    </div>
                  )}
                  {p.status === 'REJECTED' && p.verificationNotes && <p className="mt-2 text-sm text-coral-700">{t('notVerified', { note: p.verificationNotes })}</p>}
                  {!!p.refunds?.length && <p className="mt-2 text-sm text-ink-soft">{t('refundStatus', { status: statusLabel(p.refunds[0].status, 'refund') })}</p>}
                </li>
              ))}
            </ul>
          )}
      </Card>
      <RespondDialog payment={respond} onClose={() => setRespond(null)} onDone={() => { setRespond(null); void reload(); }} />
    </>
  );
}

// ------------------------------------------------------------------ refunds

function RefundRequestDialog({ open, onClose, onDone, payments }: { open: boolean; onClose: () => void; onDone: () => void; payments: Payment[] }) {
  const t = useTranslations('dash.refunds');
  const tc = useTranslations('dash.common');
  const enumLabel = useEnumLabel();
  const { user } = useAuth();
  const toast = useToast();
  const [form, setForm] = useState({ paymentId: '', originalReference: '', customerPhone: '', destinationPhone: user?.phone ?? '', reason: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const chosen = payments.find((p) => p.id === form.paymentId);
  // An online payment goes back the way it came: no reference to repeat and no phone numbers.
  const online = chosen?.provider === 'CHAPA';
  const fee = online && chosen.providerFee != null ? Number(chosen.providerFee) : 0;
  async function submit() {
    setBusy(true); setErrors({});
    try {
      await paymentsService.requestRefund(online
        ? { paymentId: form.paymentId, originalReference: chosen.reference, reason: form.reason }
        : { ...form, customerPhone: normalizePhone(form.customerPhone), destinationPhone: normalizePhone(form.destinationPhone) });
      toast.success(t('requested'));
      onDone();
    } catch (e) { const fe = fieldErrors(e); setErrors(Object.keys(fe).length ? fe : { form: errorMessage(e) }); } finally { setBusy(false); }
  }
  return (
    <Dialog open={open} onClose={onClose} title={t('requestTitle')} size="lg" description={t('requestDescription')}>
      <div className="space-y-4">
        {errors.form && <FormAlert>{errors.form}</FormAlert>}
        <SelectField label={t('whichPayment')} value={form.paymentId} onChange={set('paymentId')} error={errors.paymentId} placeholder={t('choosePayment')}
          options={payments.map((p) => ({ value: p.id, label: `${enumLabel('paymentCategory', p.category)}${p.auction ? ` · ${p.auction.title}` : ''} · ${etb(p.submittedAmount)}` }))} />
        {online ? (
          <div className="space-y-1 rounded-lg bg-blue-50 px-3 py-2 text-sm text-ink-soft">
            <p>{t('chapaNote')}</p>
            <p className="font-semibold text-ink">{fee > 0 ? t('feeNote', { amount: etb(Number(chosen.submittedAmount) - fee), fee: etb(fee) }) : t('feeNoteGeneric')}</p>
          </div>
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t('originalReference')} value={form.originalReference} onChange={set('originalReference')} error={errors.originalReference} className="font-mono uppercase" />
              <Field label={t('paidFrom')} value={form.customerPhone} onChange={set('customerPhone')} error={errors.customerPhone} inputMode="tel" />
            </div>
            <Field label={t('sendTo')} value={form.destinationPhone} onChange={set('destinationPhone')} error={errors.destinationPhone} inputMode="tel" />
          </>
        )}
        <TextareaField label={t('reason')} rows={3} value={form.reason} onChange={set('reason')} error={errors.reason} hint={t('reasonHint')} />
        <p className="rounded-lg bg-paper px-3 py-2 text-xs text-ink-soft">{t(online ? 'processChapa' : 'process')}</p>
        <div className="flex justify-end gap-2"><Button variant="secondary" onClick={onClose}>{tc('cancel')}</Button><Button onClick={submit} loading={busy}>{t('submit')}</Button></div>
      </div>
    </Dialog>
  );
}

const REFUND_STEPS = ['REQUESTED', 'UNDER_REVIEW', 'APPROVED', 'PROCESSING', 'COMPLETED'];

export function MyRefunds() {
  const t = useTranslations('dash.refunds');
  const fmt = useDateFormat();
  const refunds = useFetch(() => paymentsService.refunds());
  const payments = useFetch(() => paymentsService.mine());
  const [open, setOpen] = useState(false);
  const eligible = (payments.data ?? []).filter((p) => p.status === 'APPROVED' && !(p.refunds ?? []).some((r) => r.status !== 'REJECTED'));
  return (
    <>
      <PageHeader title={t('title')} description={t('description')} action={eligible.length ? <Button onClick={() => setOpen(true)} leadingIcon={<RotateCcw className="size-4" aria-hidden />}>{t('requestTitle')}</Button> : undefined} />
      <Card>
        {refunds.loading && !refunds.data ? <div className="space-y-3 p-5"><Skeleton className="h-20" /></div>
          : refunds.error && !refunds.data ? <ErrorState message={refunds.error} onRetry={refunds.reload} />
          : refunds.data && refunds.data.length === 0 ? <EmptyState icon={<RotateCcw className="size-7" aria-hidden />} title={t('empty')}>{t('emptyBody')}</EmptyState>
          : (
            <ul className="divide-y divide-line">
              {refunds.data?.map((r) => {
                const step = REFUND_STEPS.indexOf(r.status);
                const viaChapa = r.method === 'CHAPA' || (r.method !== 'MANUAL' && r.payment?.provider === 'CHAPA');
                return (
                  <li key={r.id} className="px-5 py-5 sm:px-6">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="font-bold">{etb(r.approvedAmount ?? r.requestedAmount)} {r.payment?.auction ? `· ${r.payment.auction.title}` : ''}</p>
                        <p className="mt-0.5 text-sm text-ink-soft">{t.rich(viaChapa ? 'summaryChapa' : 'summary', { reference: r.originalReference, phone: r.destinationPhone, date: fmt.date(r.createdAt), mono: (c) => <span className="font-mono">{c}</span> })}</p>
                      </div>
                      <StatusBadge status={r.status} context="refund" />
                    </div>
                    {r.status !== 'REJECTED' && (
                      <div className="mt-4 flex gap-1.5" aria-hidden>{REFUND_STEPS.map((s, i) => <span key={s} className={`h-1.5 flex-1 rounded-full ${i <= step ? 'bg-leaf-500' : 'bg-paper-deep'}`} />)}</div>
                    )}
                    {r.status === 'COMPLETED' && <p className="mt-3 text-sm text-leaf-700">{t.rich(viaChapa ? 'sentChapa' : 'sent', { date: fmt.dateTime(r.transferredAt ?? r.completedAt ?? r.createdAt), reference: r.transferReference ?? '', mono: (c) => <span className="font-mono font-semibold">{c}</span> })}</p>}
                    {r.status === 'REJECTED' && <p className="mt-2 text-sm text-coral-700">{r.rejectionReason}</p>}
                  </li>
                );
              })}
            </ul>
          )}
      </Card>
      {open && <RefundRequestDialog open onClose={() => setOpen(false)} payments={eligible} onDone={() => { setOpen(false); void refunds.reload(); void payments.reload(); }} />}
    </>
  );
}
