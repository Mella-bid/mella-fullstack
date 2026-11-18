'use client';

import { ArrowRight, Gavel, ImageOff, Receipt, RotateCcw } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { AuctionCatalogue } from '@/components/auctions/public-auctions';
import { PageHeader } from '@/components/dashboard/page-header';
import { Button, buttonStyles } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { SelectField, TextareaField } from '@/components/ui/form-controls';
import { Card, CardHeader, EmptyState, ErrorState, FormAlert, Skeleton } from '@/components/ui/primitives';
import { StatusBadge } from '@/components/ui/status';
import { useAuth } from '@/hooks/use-auth';
import { useFetch } from '@/hooks/use-fetch';
import { useToast } from '@/hooks/use-toast';
import { errorMessage } from '@/lib/forms';
import { CATEGORY_LABEL, etb, statusInfo } from '@/lib/format';
import { formatDate } from '@/lib/utils';
import { normalizePhone } from '@/lib/validation';
import { auctionsService, paymentsService } from '@/services/auctions';
import type { Payment } from '@/types/admin';

function fieldErrors(e: unknown) {
  const fe = (e as { fieldErrors?: Record<string, string[]> })?.fieldErrors;
  return fe ? Object.fromEntries(Object.entries(fe).map(([k, v]) => [k, v[0]])) : {};
}

// ------------------------------------------------------------------ my auctions

export function MyAuctions() {
  const { data, error, loading, reload } = useFetch(() => auctionsService.myRegistrations());
  const [browse, setBrowse] = useState(false);
  return (
    <>
      <PageHeader title="Auctions" description="Auctions you have registered for, and what to do next in each." action={<Button variant={browse ? 'secondary' : 'primary'} onClick={() => setBrowse((b) => !b)}>{browse ? 'Show my auctions' : 'Browse auctions'}</Button>} />
      {browse ? <AuctionCatalogue basePath="/dashboard/auctions" /> : (
        <Card>
          {loading && !data ? <div className="space-y-3 p-5"><Skeleton className="h-20" /><Skeleton className="h-20" /></div>
            : error && !data ? <ErrorState message={error} onRetry={reload} />
            : data && data.length === 0 ? (
              <EmptyState icon={<Gavel className="size-7" aria-hidden />} title="You have not joined an auction yet">
                <p>Pick a lot, pay its registration fee through Telebirr and bid once you are approved.</p>
                <button type="button" onClick={() => setBrowse(true)} className={buttonStyles('primary', 'md', 'mt-4')}>Browse auctions</button>
              </EmptyState>
            ) : (
              <ul className="divide-y divide-line">
                {data?.map((r) => {
                  const pay = r.payments[0];
                  const next = r.status === 'PENDING_PAYMENT'
                    ? pay && pay.status !== 'REJECTED' ? `Payment ${statusInfo(pay.status, 'payment').label.toLowerCase()}` : 'Pay the registration fee'
                    : r.status === 'APPROVED' ? (r.auction.status === 'LIVE' ? 'Bidding is live' : r.outcome === 'WON' ? 'You won — pay for your item' : r.outcome === 'LOST' ? 'Auction ended' : 'Ready to bid') : statusInfo(r.status).label;
                  return (
                    <li key={r.id}>
                      <Link href={`/dashboard/auctions/${r.auction.id}`} className="flex items-center gap-4 px-5 py-4 hover:bg-paper sm:px-6">
                        <span className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-xl bg-paper-deep text-ink-muted">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          {r.auction.coverImageUrl ? <img src={r.auction.coverImageUrl} alt="" className="size-full object-cover" /> : <ImageOff className="size-5" aria-hidden />}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-bold">{r.auction.title}</span>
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
      toast.success('Thanks. Your payment is back in the verification queue.');
      onDone();
    } catch (e) { const fe = fieldErrors(e); setErrors(Object.keys(fe).length ? fe : { form: errorMessage(e) }); } finally { setBusy(false); }
  }
  return (
    <Dialog open onClose={onClose} title="Reply to the finance team" size="lg">
      <div className="space-y-4">
        <div className="rounded-xl bg-coral-50 p-4 text-sm text-coral-700"><p className="font-bold">Their question</p><p className="mt-1">{payment.infoRequest}</p></div>
        {errors.form && <FormAlert>{errors.form}</FormAlert>}
        <TextareaField label="Your answer" rows={3} value={form.response} onChange={set('response')} error={errors.response} />
        <p className="text-sm font-semibold">Correct any details below (leave blank to keep them)</p>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Transaction number" placeholder={payment.reference} value={form.reference} onChange={set('reference')} error={errors.reference} className="font-mono uppercase" />
          <Field label="Sender phone" placeholder={payment.senderPhone} value={form.senderPhone} onChange={set('senderPhone')} error={errors.senderPhone} />
          <Field label="Amount (ETB)" type="number" placeholder={payment.submittedAmount} value={form.amount} onChange={set('amount')} error={errors.amount} />
        </div>
        <div className="flex justify-end gap-2"><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={submit} loading={busy}>Send reply</Button></div>
      </div>
    </Dialog>
  );
}

export function MyPayments() {
  const { data, error, loading, reload } = useFetch(() => paymentsService.mine());
  const [respond, setRespond] = useState<Payment | null>(null);
  return (
    <>
      <PageHeader title="Payments" description="Telebirr transfers you have submitted and where each one is in verification." />
      <Card>
        {loading && !data ? <div className="space-y-3 p-5"><Skeleton className="h-16" /><Skeleton className="h-16" /></div>
          : error && !data ? <ErrorState message={error} onRetry={reload} />
          : data && data.length === 0 ? <EmptyState icon={<Receipt className="size-7" aria-hidden />} title="No payments yet">When you pay a registration fee through Telebirr and submit the transaction number, it appears here.</EmptyState>
          : (
            <ul className="divide-y divide-line">
              {data?.map((p) => (
                <li key={p.id} className="px-5 py-4 sm:px-6">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-bold">{CATEGORY_LABEL[p.category]}{p.auction ? ` · ${p.auction.title}` : ''}</p>
                      <p className="mt-0.5 text-sm text-ink-soft"><span className="font-mono">{p.reference}</span> · {etb(p.submittedAmount)} from {p.senderPhone} · {formatDate(p.transactionDate, true)}</p>
                    </div>
                    <StatusBadge status={p.status} context="payment" />
                  </div>
                  {p.status === 'INFO_REQUIRED' && (
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-coral-50 px-4 py-3 text-sm text-coral-700">
                      <p><span className="font-bold">Information needed:</span> {p.infoRequest}</p>
                      <Button size="sm" onClick={() => setRespond(p)}>Reply</Button>
                    </div>
                  )}
                  {p.status === 'REJECTED' && p.verificationNotes && <p className="mt-2 text-sm text-coral-700">Not verified: {p.verificationNotes}</p>}
                  {!!p.refunds?.length && <p className="mt-2 text-sm text-ink-soft">Refund: {statusInfo(p.refunds[0].status, 'refund').label}</p>}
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
  const { user } = useAuth();
  const toast = useToast();
  const [form, setForm] = useState({ paymentId: '', originalReference: '', customerPhone: '', destinationPhone: user?.phone ?? '', reason: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));
  async function submit() {
    setBusy(true); setErrors({});
    try {
      await paymentsService.requestRefund({ ...form, customerPhone: normalizePhone(form.customerPhone), destinationPhone: normalizePhone(form.destinationPhone) });
      toast.success('Refund requested. We will review it and keep you updated.');
      onDone();
    } catch (e) { const fe = fieldErrors(e); setErrors(Object.keys(fe).length ? fe : { form: errorMessage(e) }); } finally { setBusy(false); }
  }
  return (
    <Dialog open={open} onClose={onClose} title="Request a refund" size="lg" description="To protect you, repeat the details of the original Telebirr payment.">
      <div className="space-y-4">
        {errors.form && <FormAlert>{errors.form}</FormAlert>}
        <SelectField label="Which payment?" value={form.paymentId} onChange={set('paymentId')} error={errors.paymentId} placeholder="Choose a verified payment"
          options={payments.map((p) => ({ value: p.id, label: `${CATEGORY_LABEL[p.category]}${p.auction ? ` · ${p.auction.title}` : ''} · ${etb(p.submittedAmount)}` }))} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Original transaction number" value={form.originalReference} onChange={set('originalReference')} error={errors.originalReference} className="font-mono uppercase" />
          <Field label="Phone you paid from" value={form.customerPhone} onChange={set('customerPhone')} error={errors.customerPhone} inputMode="tel" />
        </div>
        <Field label="Send the refund to (Telebirr number)" value={form.destinationPhone} onChange={set('destinationPhone')} error={errors.destinationPhone} inputMode="tel" />
        <TextareaField label="Reason" rows={3} value={form.reason} onChange={set('reason')} error={errors.reason} hint="At least 10 characters." />
        <p className="rounded-lg bg-paper px-3 py-2 text-xs text-ink-soft">Refunds are reviewed and approved by different people, then sent by hand through Telebirr. You will be notified at each step.</p>
        <div className="flex justify-end gap-2"><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={submit} loading={busy}>Request refund</Button></div>
      </div>
    </Dialog>
  );
}

const REFUND_STEPS = ['REQUESTED', 'UNDER_REVIEW', 'APPROVED', 'PROCESSING', 'COMPLETED'];

export function MyRefunds() {
  const refunds = useFetch(() => paymentsService.refunds());
  const payments = useFetch(() => paymentsService.mine());
  const [open, setOpen] = useState(false);
  const eligible = (payments.data ?? []).filter((p) => p.status === 'APPROVED' && !(p.refunds ?? []).some((r) => r.status !== 'REJECTED'));
  return (
    <>
      <PageHeader title="Refunds" description="Refunds are transferred to you by hand through Telebirr after two people approve them." action={eligible.length ? <Button onClick={() => setOpen(true)} leadingIcon={<RotateCcw className="size-4" aria-hidden />}>Request a refund</Button> : undefined} />
      <Card>
        {refunds.loading && !refunds.data ? <div className="space-y-3 p-5"><Skeleton className="h-20" /></div>
          : refunds.error && !refunds.data ? <ErrorState message={refunds.error} onRetry={refunds.reload} />
          : refunds.data && refunds.data.length === 0 ? <EmptyState icon={<RotateCcw className="size-7" aria-hidden />} title="No refunds">If an auction misses its goal, your fee is refunded automatically and you can follow it here.</EmptyState>
          : (
            <ul className="divide-y divide-line">
              {refunds.data?.map((r) => {
                const step = REFUND_STEPS.indexOf(r.status);
                return (
                  <li key={r.id} className="px-5 py-5 sm:px-6">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="font-bold">{etb(r.approvedAmount ?? r.requestedAmount)} {r.payment?.auction ? `· ${r.payment.auction.title}` : ''}</p>
                        <p className="mt-0.5 text-sm text-ink-soft">Original payment <span className="font-mono">{r.originalReference}</span> · to {r.destinationPhone} · requested {formatDate(r.createdAt)}</p>
                      </div>
                      <StatusBadge status={r.status} context="refund" />
                    </div>
                    {r.status !== 'REJECTED' && (
                      <div className="mt-4 flex gap-1.5" aria-hidden>{REFUND_STEPS.map((s, i) => <span key={s} className={`h-1.5 flex-1 rounded-full ${i <= step ? 'bg-leaf-500' : 'bg-paper-deep'}`} />)}</div>
                    )}
                    {r.status === 'COMPLETED' && <p className="mt-3 text-sm text-leaf-700">Sent on {formatDate(r.transferredAt ?? r.completedAt ?? r.createdAt, true)} · Telebirr reference <span className="font-mono font-semibold">{r.transferReference}</span></p>}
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
