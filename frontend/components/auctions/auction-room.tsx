'use client';

import { ClockLabel, ClockValue } from '@/components/marketplace/clock';
import { countdownOf } from '@/lib/marketplace';
import { AlertTriangle, ArrowLeft, Check, Clock, Crown, Flag, Gavel, Hourglass, Trophy } from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useState } from 'react';
import { VerifyEmail } from '@/components/auth/verify-email';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { TextareaField } from '@/components/ui/form-controls';
import { Card, CardHeader, ErrorState, FormAlert, Skeleton } from '@/components/ui/primitives';
import { StatusBadge } from '@/components/ui/status';
import { useAuth } from '@/hooks/use-auth';
import { useDateFormat } from '@/hooks/use-date-format';
import { useFetch } from '@/hooks/use-fetch';
import { usePolling } from '@/hooks/use-polling';
import { useToast } from '@/hooks/use-toast';
import { applyApiErrors, errorMessage } from '@/lib/forms';
import { etb } from '@/lib/format';
import { haptic } from '@/lib/telegram-runtime';
import { cn } from '@/lib/utils';
import { auctionsService, paymentsService } from '@/services/auctions';
import { ShareAuctionButton } from '@/components/telegram/share-auction-button';
import { isLivePayment, type Payment, type PublicAuction, type Standing } from '@/types/admin';
import { AuctionAbout, AuctionShowcase, BidHistory } from './auction-showcase';
import { PayOptions } from './payment-form';
import { ChapaPending } from './chapa-pending';

/** Most lots: register & pay -> verification -> bid. Lots needing a manual review add an eligibility step. */
const stepsFor = (review: boolean) => (review ? ['pay', 'verification', 'eligibility', 'bid'] as const : ['pay', 'verification', 'bid'] as const);

function stepIndex(s: Standing, review: boolean): number {
  const r = s.registration;
  if (!r || r.status === 'WITHDRAWN') return 0;
  if (r.status === 'PENDING_PAYMENT') return r.payments.some(isLivePayment) ? 1 : 0;
  if (r.status === 'PAYMENT_VERIFIED') return review ? 2 : 1;
  return review ? 3 : 2;
}

function Stepper({ current, review }: { current: number; review: boolean }) {
  const t = useTranslations('room.steps');
  const steps = stepsFor(review);
  return (
    <ol className={cn('grid gap-1.5', steps.length === 4 ? 'grid-cols-4' : 'grid-cols-3')} aria-label={t('label')}>
      {steps.map((label, i) => (
        <li key={label} className="text-center" aria-current={i === current ? 'step' : undefined}>
          <span className={cn('mx-auto grid size-7 place-items-center rounded-full text-xs font-bold', i < current ? 'bg-leaf-500 text-white' : i === current ? 'bg-blue-600 text-white ring-4 ring-blue-100' : 'bg-paper-deep text-ink-muted')}>
            {i < current ? <Check className="size-3.5" aria-hidden /> : i + 1}
          </span>
          <span className={cn('mt-1 block text-[0.68rem] font-semibold leading-tight', i === current ? 'text-indigo-ink' : 'text-ink-muted')}>{t(label)}</span>
        </li>
      ))}
    </ol>
  );
}

function PaymentStatusNote({ p }: { p: Payment }) {
  const t = useTranslations('room');
  if (p.status === 'INFO_REQUIRED') {
    return (
      <div role="alert" className="rounded-xl border border-coral-500/30 bg-coral-50 p-4 text-sm text-coral-700">
        <p className="font-bold">{t('infoTitle')}</p>
        <p className="mt-1">{p.infoRequest}</p>
        <Link href="/dashboard/payments" className="mt-2 inline-block font-semibold underline underline-offset-2">{t('infoReply')}</Link>
      </div>
    );
  }
  return (
    <div className="rounded-xl border border-line bg-paper p-4 text-sm">
      <div className="flex flex-wrap items-center gap-2"><StatusBadge status={p.status} context="payment" /><span className="font-mono text-xs">{p.reference}</span></div>
      <p className="mt-2 text-ink-soft">{p.status === 'APPROVED' ? t('verified') : t('checking')}</p>
    </div>
  );
}

function BidPanel({ a, standing, onBid }: { a: PublicAuction; standing: Standing; onBid: () => void }) {
  const t = useTranslations('room.bid');
  const tc = useTranslations('dash.common');
  const ta = useTranslations('auctions');
  const toast = useToast();
  const min = a.currentBidAmount ? Number(a.currentBidAmount) + Number(a.minIncrement) : Number(a.startingBid);
  const [amount, setAmount] = useState('');
  const [confirm, setConfirm] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const inc = Number(a.minIncrement);

  function review() {
    setErr(null);
    const n = Number(amount || min);
    if (!Number.isFinite(n) || n < min) { haptic.error(); setErr(t('atLeast', { amount: etb(min) })); return; }
    haptic.tap();
    setConfirm(n);
  }

  async function place() {
    if (confirm === null) return;
    setBusy(true);
    try {
      await auctionsService.bid(a.id, confirm);
      haptic.success(); // a short vibration inside the Telegram Mini App; nothing elsewhere
      toast.success(t('placed', { amount: etb(confirm) }));
      setAmount('');
      setConfirm(null);
      onBid();
    } catch (e) { haptic.error(); setErr(errorMessage(e)); setConfirm(null); onBid(); } finally { setBusy(false); }
  }

  const clock = countdownOf(a);
  return (
    <div className="space-y-4">
      {/* The two numbers a bidder watches, next to where they bid (the photos sit above this on phones). */}
      <dl className="grid grid-cols-2 overflow-hidden rounded-xl border border-line bg-paper">
        <div className="px-4 py-3">
          <dt className="text-xs font-semibold text-ink-muted">{ta(a.currentBidAmount ? 'currentBid' : 'startingBid')}</dt>
          <dd className="mt-0.5 whitespace-nowrap font-display text-lg font-extrabold tabular text-coral-700 sm:text-xl">{etb(a.currentBidAmount ?? a.startingBid)}</dd>
        </div>
        {clock && (
          <div className="border-l border-line px-4 py-3">
            <dt className="text-xs font-semibold text-ink-muted"><ClockLabel clock={clock} /></dt>
            <dd className="mt-0.5 whitespace-nowrap font-display text-lg font-extrabold tabular sm:text-xl"><ClockValue clock={clock} /></dd>
          </div>
        )}
      </dl>
      {standing.isLeading
        ? <p className="flex items-center gap-2 rounded-xl bg-leaf-50 px-4 py-3 text-sm font-bold text-leaf-700"><Crown className="size-4" aria-hidden />{t('leading', { amount: etb(standing.myHighestBid) })}</p>
        : standing.myHighestBid
          ? <p className="flex items-center gap-2 rounded-xl bg-marigold-300/40 px-4 py-3 text-sm font-bold text-[#7a5200]"><AlertTriangle className="size-4" aria-hidden />{t('outbid', { amount: etb(standing.myHighestBid) })}</p>
          : null}
      {err && <FormAlert>{err}</FormAlert>}
      <Field label={t('yourBid')} type="number" inputMode="decimal" min={min} step="0.01" value={amount} placeholder={String(min)} onChange={(e) => setAmount(e.target.value)} hint={t('hint', { min: etb(min), inc: etb(inc) })} disabled={standing.isLeading} />
      <div className="flex flex-wrap gap-2">
        {[min, min + inc, min + inc * 4].map((v) => (
          <button key={v} type="button" disabled={standing.isLeading} onClick={() => setAmount(String(v))} className="h-10 rounded-lg border border-line-strong bg-white px-3.5 text-sm font-semibold tabular transition-colors hover:border-blue-300 hover:bg-blue-50 disabled:opacity-50">{etb(v)}</button>
        ))}
      </div>
      <Button size="lg" className="w-full" onClick={review} disabled={standing.isLeading} leadingIcon={<Gavel className="size-4" aria-hidden />}>{t('review')}</Button>
      <Dialog open={confirm !== null} onClose={() => setConfirm(null)} title={t('confirmTitle')}>
        <p className="text-ink-soft">{t('youAreBidding')}</p>
        <p className="display-wide font-display text-3xl font-extrabold tabular">{confirm !== null && etb(confirm)}</p>
        <p className="mt-2 text-sm text-ink-soft">{t('binding', { title: a.title })}</p>
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setConfirm(null)}>{tc('cancel')}</Button>
          <Button onClick={place} loading={busy}>{t('place')}</Button>
        </div>
      </Dialog>
    </div>
  );
}

function DisputeDialog({ auctionId, open, onClose }: { auctionId: string; open: boolean; onClose: () => void }) {
  const t = useTranslations('room.dispute');
  const tc = useTranslations('dash.common');
  const toast = useToast();
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  async function submit() {
    setBusy(true);
    setErrors({});
    try {
      await paymentsService.openDispute({ auctionId, subject, description });
      toast.success(t('sent'));
      setSubject(''); setDescription(''); onClose();
    } catch (e) {
      const fe: Record<string, string> = {};
      applyApiErrors(e, (k: any, v: any) => { fe[k] = v.message; });
      setErrors(Object.keys(fe).length ? fe : { form: errorMessage(e) });
    } finally { setBusy(false); }
  }
  return (
    <Dialog open={open} onClose={onClose} title={t('title')} description={t('description')}>
      <div className="space-y-4">
        {errors.form && <FormAlert>{errors.form}</FormAlert>}
        <Field label={t('subject')} value={subject} onChange={(e) => setSubject(e.target.value)} error={errors.subject} maxLength={120} />
        <TextareaField label={t('what')} rows={5} value={description} onChange={(e) => setDescription(e.target.value)} error={errors.description} hint={t('hint')} />
        <div className="flex justify-end gap-2"><Button variant="secondary" onClick={onClose}>{tc('cancel')}</Button><Button onClick={submit} loading={busy}>{t('send')}</Button></div>
      </div>
    </Dialog>
  );
}

/** The signed-in customer's view of one auction: registration, Telebirr payment, eligibility, bidding, result. */
export function AuctionRoom({ id }: { id: string }) {
  const t = useTranslations('room');
  const fmt = useDateFormat();
  const { user } = useAuth();
  const toast = useToast();
  const auction = useFetch(() => auctionsService.get(id), [id]);
  const standing = useFetch(() => auctionsService.standing(id), [id]);
  const bids = useFetch(() => auctionsService.bids(id), [id]);
  const [busy, setBusy] = useState(false);
  const [dispute, setDispute] = useState(false);
  const a = auction.data;
  const live = a?.status === 'LIVE';
  const refresh = () => { void auction.reload(); void standing.reload(); void bids.reload(); };
  usePolling(refresh, live ? 5000 : a?.status === 'PUBLISHED' ? 30000 : null);

  if ((auction.loading && !a) || (standing.loading && !standing.data)) return <Skeleton className="h-[30rem]" />;
  if (auction.error || !a) return <ErrorState message={auction.error ?? t('notFound')} onRetry={auction.reload} />;
  const s = standing.data ?? { registration: null, myHighestBid: null, isLeading: false, auctionPayment: null };
  const reg = s.registration;
  const isWinner = a.status === 'COMPLETED' && reg?.outcome === 'WON';
  // Same window the API enforces: a lot past its closing time (or registration deadline) takes no new entrants or fees.
  const now = Date.now();
  const beforeEnd = new Date(a.endsAt).getTime() > now;
  const registrationOpen = ['PUBLISHED', 'LIVE', 'PAUSED'].includes(a.status) && beforeEnd
    && (!a.registrationClosesAt || new Date(a.registrationClosesAt).getTime() > now);
  const canRegister = registrationOpen && (!reg || reg.status === 'WITHDRAWN');
  const me = reg ? { number: reg.bidderNumber, username: user?.telegramUsername } : null;

  const free = Number(a.registrationFee) <= 0;
  const review = !!a.requireEligibilityReview;
  async function doRegister() {
    setBusy(true);
    try { await auctionsService.register(id); toast.success(free && !review ? t('registeredBid') : t('registered')); refresh(); }
    catch (e) { toast.error(errorMessage(e)); } finally { setBusy(false); }
  }
  /** Registers on the fly so customers pay and register in one step. */
  async function ensureRegistration() {
    const r = await auctionsService.register(id);
    return r.id;
  }
  async function withdraw() {
    setBusy(true);
    try { await auctionsService.withdraw(id); toast.success(t('withdrawn')); refresh(); }
    catch (e) { toast.error(errorMessage(e)); } finally { setBusy(false); }
  }

  let panel: React.ReactNode;
  if (user?.isStaff) {
    panel = <p className="text-sm text-ink-soft">{t('staff')}</p>;
  } else if (canRegister && s.needsVerification && user) {
    // Before any payment steps: nobody should pay and then be refused.
    panel = (
      <div className="space-y-4">
        <p className="text-sm text-ink-soft">{t.rich('verifyFirst', { b: (c) => <strong className="text-night">{c}</strong> })}</p>
        <VerifyEmail user={user} onVerified={refresh} />
      </div>
    );
  } else if (canRegister && free) {
    panel = (
      <div className="space-y-4">
        <p className="text-sm text-ink-soft">{t('free')} {review ? t('freeReview') : t('freeBid')}</p>
        <Button size="lg" className="w-full" onClick={doRegister} loading={busy}>{t('join')}</Button>
      </div>
    );
  } else if (canRegister) {
    panel = (
      <div className="space-y-5">
        <p className="text-sm text-ink-soft">{t('payIntro', { fee: etb(a.registrationFee) })} {review ? t('payIntroReview') : t('payIntroBid')}</p>
        <PayOptions category="REGISTRATION_FEE" beforeSubmit={ensureRegistration} amount={a.registrationFee} onSubmitted={refresh} submitLabel={t('registerAndPay')} />
      </div>
    );
  } else if (!reg) {
    panel = <p className="text-sm text-ink-soft">{t('closed')}</p>;
  } else if (reg.status === 'PENDING_PAYMENT') {
    const active = reg.payments.find(isLivePayment);
    const rejected = reg.payments.find((p) => p.status === 'REJECTED');
    const awaiting = reg.payments.find((p) => p.status === 'AWAITING_PAYMENT');
    panel = active ? <PaymentStatusNote p={active as Payment} /> : !beforeEnd || !['PUBLISHED', 'LIVE', 'PAUSED'].includes(a.status) ? <p className="text-sm text-ink-soft">{t('closed')}</p> : (
      <div className="space-y-5">
        {awaiting && <ChapaPending txRef={awaiting.reference} onSettled={refresh} />}
        {rejected && <FormAlert>{t('rejectedPayment', { reference: rejected.reference, note: (rejected as Payment).verificationNotes ?? t('checkDetails') })}</FormAlert>}
        <PayOptions category="REGISTRATION_FEE" registrationId={reg.id} amount={a.registrationFee} onSubmitted={refresh} />
        <button type="button" onClick={withdraw} disabled={busy} className="text-sm font-semibold text-ink-muted underline underline-offset-2 hover:text-coral-700">{t('withdraw')}</button>
      </div>
    );
  } else if (reg.status === 'PAYMENT_VERIFIED') {
    panel = <p className="flex items-start gap-2 text-sm text-ink-soft"><Hourglass className="mt-0.5 size-4 shrink-0 text-blue-600" aria-hidden />{t('feeVerified')}</p>;
  } else if (reg.status === 'REJECTED') {
    panel = <FormAlert>{reg.eligibilityNote ? t('notApprovedNote', { note: reg.eligibilityNote }) : t('notApproved')}</FormAlert>;
  } else if (reg.status === 'REFUNDED') {
    panel = <p className="text-sm text-ink-soft">{t('refunded')}</p>;
  } else if (isWinner) {
    panel = (
      <div className="space-y-4">
        <p className="flex items-center gap-2 rounded-xl bg-leaf-50 px-4 py-3 font-bold text-leaf-700"><Trophy className="size-5" aria-hidden />{t('won', { amount: etb(a.winningAmount) })}</p>
        {s.auctionPayment && isLivePayment(s.auctionPayment)
          ? <PaymentStatusNote p={s.auctionPayment} />
          : <>
              {s.auctionPayment?.status === 'AWAITING_PAYMENT' && <ChapaPending txRef={s.auctionPayment.reference} onSettled={refresh} />}
              <PayOptions category="AUCTION_PAYMENT" auctionId={a.id} amount={a.winningAmount ?? '0'} onSubmitted={refresh} />
            </>}
      </div>
    );
  } else if (a.status === 'COMPLETED') {
    panel = <p className="text-sm text-ink-soft">{t('ended')} {reg.outcome === 'LOST' ? t('lost') : ''}</p>;
  } else if (a.status === 'LIVE') {
    panel = <BidPanel a={a} standing={s} onBid={refresh} />;
  } else if (a.status === 'PUBLISHED') {
    panel = <p className="flex items-start gap-2 text-sm text-ink-soft"><Clock className="mt-0.5 size-4 shrink-0 text-blue-600" aria-hidden />{t('approved', { when: fmt.relative(a.startsAt) })}</p>;
  } else {
    panel = <p className="text-sm text-ink-soft">{a.status === 'PAUSED' ? t('paused') : a.status === 'CLOSED' ? t('closing') : t('cancelled')}</p>;
  }

  return (
    <div>
      <div className="mb-6 flex items-center justify-between gap-3">
        <Link href="/dashboard/auctions" className="inline-flex items-center gap-1.5 text-sm font-semibold text-blue-700 hover:underline"><ArrowLeft className="size-4" aria-hidden />{t('back')}</Link>
        <ShareAuctionButton id={a.id} title={a.title} />
      </div>
      {/* Phones: photos and price, then the bidding panel, then the description. Wide screens: panel alongside. */}
      <div className="grid gap-6 sm:gap-8 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="min-w-0 xl:col-start-1"><AuctionShowcase a={a} withAbout={false} /></div>
        <aside className="space-y-6 xl:sticky xl:top-6 xl:col-start-2 xl:row-span-2 xl:row-start-1 xl:self-start">
          <Card>
            <CardHeader title={t('participation')} description={reg && reg.status !== 'WITHDRAWN' ? user?.telegramUsername ? t('youAreNamed', { username: user.telegramUsername }) : t('youAre', { number: reg.bidderNumber }) : undefined} />
            <div className="space-y-5 p-5 sm:p-6">
              {!user?.isStaff && <Stepper current={stepIndex(s, review)} review={review} />}
              {panel}
            </div>
          </Card>
          <Card>
            <CardHeader title={t('history')} description={live ? t('updates') : undefined} />
            {bids.data ? <BidHistory bids={bids.data} me={me} /> : <div className="p-5"><Skeleton className="h-24" /></div>}
          </Card>
          {reg && reg.status !== 'WITHDRAWN' && (
            <button type="button" onClick={() => setDispute(true)} className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink-muted hover:text-coral-700"><Flag className="size-4" aria-hidden />{t('report')}</button>
          )}
        </aside>
        <div className="min-w-0 xl:col-start-1"><AuctionAbout a={a} /></div>
      </div>
      <DisputeDialog auctionId={id} open={dispute} onClose={() => setDispute(false)} />
    </div>
  );
}
