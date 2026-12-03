'use client';

import { AlertTriangle, ArrowLeft, Check, Clock, Crown, Flag, Gavel, Hourglass, Trophy } from 'lucide-react';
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
import { useFetch } from '@/hooks/use-fetch';
import { usePolling } from '@/hooks/use-polling';
import { useToast } from '@/hooks/use-toast';
import { applyApiErrors, errorMessage } from '@/lib/forms';
import { etb, relative } from '@/lib/format';
import { haptic } from '@/lib/telegram-runtime';
import { cn } from '@/lib/utils';
import { auctionsService, paymentsService } from '@/services/auctions';
import { ShareAuctionButton } from '@/components/telegram/share-auction-button';
import type { Payment, PublicAuction, Standing } from '@/types/admin';
import { AuctionShowcase, BidHistory } from './auction-showcase';
import { PaymentForm, TelebirrInstructions } from './payment-form';

/** Most lots: register & pay -> verification -> bid. Lots needing a manual review add an eligibility step. */
const stepsFor = (review: boolean) => (review ? ['Register & pay', 'Verification', 'Eligibility', 'Bid'] : ['Register & pay', 'Verification', 'Bid']);

function stepIndex(s: Standing, review: boolean): number {
  const r = s.registration;
  if (!r || r.status === 'WITHDRAWN') return 0;
  if (r.status === 'PENDING_PAYMENT') return r.payments.some((p) => p.status !== 'REJECTED') ? 1 : 0;
  if (r.status === 'PAYMENT_VERIFIED') return review ? 2 : 1;
  return review ? 3 : 2;
}

function Stepper({ current, review }: { current: number; review: boolean }) {
  const steps = stepsFor(review);
  return (
    <ol className={cn('grid gap-1.5', steps.length === 4 ? 'grid-cols-4' : 'grid-cols-3')} aria-label="Your progress">
      {steps.map((label, i) => (
        <li key={label} className="text-center" aria-current={i === current ? 'step' : undefined}>
          <span className={cn('mx-auto grid size-7 place-items-center rounded-full text-xs font-bold', i < current ? 'bg-leaf-500 text-white' : i === current ? 'bg-blue-600 text-white ring-4 ring-blue-100' : 'bg-paper-deep text-ink-muted')}>
            {i < current ? <Check className="size-3.5" aria-hidden /> : i + 1}
          </span>
          <span className={cn('mt-1 block text-[0.68rem] font-semibold leading-tight', i === current ? 'text-indigo-ink' : 'text-ink-muted')}>{label}</span>
        </li>
      ))}
    </ol>
  );
}

function PaymentStatusNote({ p }: { p: Payment }) {
  if (p.status === 'INFO_REQUIRED') {
    return (
      <div role="alert" className="rounded-xl border border-coral-500/30 bg-coral-50 p-4 text-sm text-coral-700">
        <p className="font-bold">Our finance team needs more information</p>
        <p className="mt-1">{p.infoRequest}</p>
        <Link href="/dashboard/payments" className="mt-2 inline-block font-semibold underline underline-offset-2">Reply on the payments page</Link>
      </div>
    );
  }
  return (
    <div className="rounded-xl border border-line bg-paper p-4 text-sm">
      <div className="flex flex-wrap items-center gap-2"><StatusBadge status={p.status} context="payment" /><span className="font-mono text-xs">{p.reference}</span></div>
      <p className="mt-2 text-ink-soft">{p.status === 'APPROVED' ? 'Verified by our finance team.' : 'A finance officer is checking this transfer against Mella’s Telebirr statement, usually within a few working hours. You will get a notification as soon as it is verified.'}</p>
    </div>
  );
}

function BidPanel({ a, standing, onBid }: { a: PublicAuction; standing: Standing; onBid: () => void }) {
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
    if (!Number.isFinite(n) || n < min) { haptic.error(); setErr(`Bid at least ${etb(min)}.`); return; }
    haptic.tap();
    setConfirm(n);
  }

  async function place() {
    if (confirm === null) return;
    setBusy(true);
    try {
      await auctionsService.bid(a.id, confirm);
      haptic.success(); // a short vibration inside the Telegram Mini App; nothing elsewhere
      toast.success(`Bid of ${etb(confirm)} placed.`);
      setAmount('');
      setConfirm(null);
      onBid();
    } catch (e) { haptic.error(); setErr(errorMessage(e)); setConfirm(null); onBid(); } finally { setBusy(false); }
  }

  return (
    <div className="space-y-4">
      {standing.isLeading
        ? <p className="flex items-center gap-2 rounded-xl bg-leaf-50 px-4 py-3 text-sm font-bold text-leaf-700"><Crown className="size-4" aria-hidden />You have the highest bid ({etb(standing.myHighestBid)})</p>
        : standing.myHighestBid
          ? <p className="flex items-center gap-2 rounded-xl bg-marigold-300/40 px-4 py-3 text-sm font-bold text-[#7a5200]"><AlertTriangle className="size-4" aria-hidden />You have been outbid. Your best bid: {etb(standing.myHighestBid)}</p>
          : null}
      {err && <FormAlert>{err}</FormAlert>}
      <Field label="Your bid (ETB)" type="number" inputMode="decimal" min={min} step="0.01" value={amount} placeholder={String(min)} onChange={(e) => setAmount(e.target.value)} hint={`Minimum ${etb(min)} · increments of ${etb(inc)}`} disabled={standing.isLeading} />
      <div className="flex flex-wrap gap-2">
        {[min, min + inc, min + inc * 4].map((v) => (
          <button key={v} type="button" disabled={standing.isLeading} onClick={() => setAmount(String(v))} className="rounded-lg border border-line-strong bg-white px-3 py-1.5 text-sm font-semibold tabular hover:border-blue-300 hover:bg-blue-50 disabled:opacity-50">{etb(v)}</button>
        ))}
      </div>
      <Button size="lg" className="w-full" onClick={review} disabled={standing.isLeading} leadingIcon={<Gavel className="size-4" aria-hidden />}>Review bid</Button>
      <Dialog open={confirm !== null} onClose={() => setConfirm(null)} title="Confirm your bid">
        <p className="text-ink-soft">You are bidding</p>
        <p className="display-wide font-display text-3xl font-extrabold tabular">{confirm !== null && etb(confirm)}</p>
        <p className="mt-2 text-sm text-ink-soft">on “{a.title}”. Bids are binding and cannot be withdrawn. If you win, you pay this amount through Telebirr.</p>
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setConfirm(null)}>Cancel</Button>
          <Button onClick={place} loading={busy}>Place bid</Button>
        </div>
      </Dialog>
    </div>
  );
}

function DisputeDialog({ auctionId, open, onClose }: { auctionId: string; open: boolean; onClose: () => void }) {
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
      toast.success('Thank you. Our support team will review this.');
      setSubject(''); setDescription(''); onClose();
    } catch (e) {
      const fe: Record<string, string> = {};
      applyApiErrors(e, (k: any, v: any) => { fe[k] = v.message; });
      setErrors(Object.keys(fe).length ? fe : { form: errorMessage(e) });
    } finally { setBusy(false); }
  }
  return (
    <Dialog open={open} onClose={onClose} title="Report a bidding problem" description="Tell us what happened. A support officer will investigate and reply.">
      <div className="space-y-4">
        {errors.form && <FormAlert>{errors.form}</FormAlert>}
        <Field label="Subject" value={subject} onChange={(e) => setSubject(e.target.value)} error={errors.subject} maxLength={120} />
        <TextareaField label="What happened?" rows={5} value={description} onChange={(e) => setDescription(e.target.value)} error={errors.description} hint="At least 20 characters. Include times and amounts if you can." />
        <div className="flex justify-end gap-2"><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={submit} loading={busy}>Send report</Button></div>
      </div>
    </Dialog>
  );
}

/** The signed-in customer's view of one auction: registration, Telebirr payment, eligibility, bidding, result. */
export function AuctionRoom({ id }: { id: string }) {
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
  if (auction.error || !a) return <ErrorState message={auction.error ?? 'Auction not found.'} onRetry={auction.reload} />;
  const s = standing.data ?? { registration: null, myHighestBid: null, isLeading: false, auctionPayment: null };
  const reg = s.registration;
  const isWinner = a.status === 'COMPLETED' && reg?.outcome === 'WON';
  const canRegister = ['PUBLISHED', 'LIVE', 'PAUSED'].includes(a.status) && (!reg || reg.status === 'WITHDRAWN');
  const myAlias = reg ? `Bidder ${reg.bidderNumber}` : null;

  const free = Number(a.registrationFee) <= 0;
  const review = !!a.requireEligibilityReview;
  async function doRegister() {
    setBusy(true);
    try { await auctionsService.register(id); toast.success(free && !review ? 'You are registered and can bid when bidding opens.' : 'You are registered.'); refresh(); }
    catch (e) { toast.error(errorMessage(e)); } finally { setBusy(false); }
  }
  /** Registers on the fly so customers pay and register in one step. */
  async function ensureRegistration() {
    const r = await auctionsService.register(id);
    return r.id;
  }
  async function withdraw() {
    setBusy(true);
    try { await auctionsService.withdraw(id); toast.success('Registration withdrawn.'); refresh(); }
    catch (e) { toast.error(errorMessage(e)); } finally { setBusy(false); }
  }

  let panel: React.ReactNode;
  if (user?.isStaff) {
    panel = <p className="text-sm text-ink-soft">Staff accounts cannot take part in auctions.</p>;
  } else if (canRegister && s.needsVerification && user) {
    // Before any payment steps: nobody should pay and then be refused.
    panel = (
      <div className="space-y-4">
        <p className="text-sm text-ink-soft"><strong className="text-night">Verify your email to join.</strong> We use it to reach you if you win. Please don’t pay the fee until this is done.</p>
        <VerifyEmail user={user} onVerified={refresh} />
      </div>
    );
  } else if (canRegister && free) {
    panel = (
      <div className="space-y-4">
        <p className="text-sm text-ink-soft">Entry to this auction is free.{review ? ' Our team will confirm your eligibility.' : ' You can bid as soon as bidding opens.'}</p>
        <Button size="lg" className="w-full" onClick={doRegister} loading={busy}>Join this auction</Button>
      </div>
    );
  } else if (canRegister) {
    panel = (
      <div className="space-y-5">
        <p className="text-sm text-ink-soft">Pay the {etb(a.registrationFee)} registration fee through Telebirr, then submit the transaction number below. That registers you &mdash; {review ? 'our team then confirms your eligibility.' : 'once our finance team verifies the transfer, you can bid.'}</p>
        <TelebirrInstructions amount={a.registrationFee} />
        <PaymentForm category="REGISTRATION_FEE" beforeSubmit={ensureRegistration} amount={a.registrationFee} onSubmitted={refresh} submitLabel="Register and submit payment" />
      </div>
    );
  } else if (!reg) {
    panel = <p className="text-sm text-ink-soft">Registration for this auction is closed.</p>;
  } else if (reg.status === 'PENDING_PAYMENT') {
    const active = reg.payments.find((p) => p.status !== 'REJECTED');
    const rejected = reg.payments.find((p) => p.status === 'REJECTED');
    panel = active ? <PaymentStatusNote p={active as Payment} /> : (
      <div className="space-y-5">
        {rejected && <FormAlert>We could not verify transaction {rejected.reference}: {(rejected as Payment).verificationNotes ?? 'please check the details'}. You can submit a different transfer.</FormAlert>}
        <TelebirrInstructions amount={a.registrationFee} />
        <PaymentForm category="REGISTRATION_FEE" registrationId={reg.id} amount={a.registrationFee} onSubmitted={refresh} />
        <button type="button" onClick={withdraw} disabled={busy} className="text-sm font-semibold text-ink-muted underline underline-offset-2 hover:text-coral-700">Withdraw my registration</button>
      </div>
    );
  } else if (reg.status === 'PAYMENT_VERIFIED') {
    panel = <p className="flex items-start gap-2 text-sm text-ink-soft"><Hourglass className="mt-0.5 size-4 shrink-0 text-blue-600" aria-hidden />Your fee is verified. Our registration team is confirming your bidding eligibility.</p>;
  } else if (reg.status === 'REJECTED') {
    panel = <FormAlert>Your registration was not approved{reg.eligibilityNote ? `: ${reg.eligibilityNote}` : '.'} Your verified fee will be refunded.</FormAlert>;
  } else if (reg.status === 'REFUNDED') {
    panel = <p className="text-sm text-ink-soft">Your registration fee was refunded.</p>;
  } else if (isWinner) {
    panel = (
      <div className="space-y-4">
        <p className="flex items-center gap-2 rounded-xl bg-leaf-50 px-4 py-3 font-bold text-leaf-700"><Trophy className="size-5" aria-hidden />You won with {etb(a.winningAmount)}</p>
        {s.auctionPayment && s.auctionPayment.status !== 'REJECTED'
          ? <PaymentStatusNote p={s.auctionPayment} />
          : <><TelebirrInstructions amount={a.winningAmount ?? '0'} /><PaymentForm category="AUCTION_PAYMENT" auctionId={a.id} amount={a.winningAmount ?? '0'} onSubmitted={refresh} /></>}
      </div>
    );
  } else if (a.status === 'COMPLETED') {
    panel = <p className="text-sm text-ink-soft">This auction has ended. {reg.outcome === 'LOST' ? 'Another bidder won. Thank you for taking part.' : ''}</p>;
  } else if (a.status === 'LIVE') {
    panel = <BidPanel a={a} standing={s} onBid={refresh} />;
  } else if (a.status === 'PUBLISHED') {
    panel = <p className="flex items-start gap-2 text-sm text-ink-soft"><Clock className="mt-0.5 size-4 shrink-0 text-blue-600" aria-hidden />You are approved. Bidding opens {relative(a.startsAt)}, once the registration goal is met.</p>;
  } else {
    panel = <p className="text-sm text-ink-soft">{a.status === 'PAUSED' ? 'Bidding is paused. It will resume shortly.' : a.status === 'CLOSED' ? 'Bidding has closed. Results are being confirmed.' : 'This auction was cancelled. Your fee will be refunded.'}</p>;
  }

  return (
    <div>
      <div className="mb-6 flex items-center justify-between gap-3">
        <Link href="/dashboard/auctions" className="inline-flex items-center gap-1.5 text-sm font-semibold text-blue-700 hover:underline"><ArrowLeft className="size-4" aria-hidden />My auctions</Link>
        <ShareAuctionButton id={a.id} title={a.title} />
      </div>
      <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <AuctionShowcase a={a} />
        <aside className="space-y-6 xl:sticky xl:top-6 xl:self-start">
          <Card>
            <CardHeader title="Your participation" description={reg && reg.status !== 'WITHDRAWN' ? `You are ${myAlias} in this auction` : undefined} />
            <div className="space-y-5 p-5 sm:p-6">
              {!user?.isStaff && <Stepper current={stepIndex(s, review)} review={review} />}
              {panel}
            </div>
          </Card>
          <Card>
            <CardHeader title="Bidding history" description={live ? 'Updates every few seconds' : undefined} />
            {bids.data ? <BidHistory bids={bids.data} highlight={myAlias} /> : <div className="p-5"><Skeleton className="h-24" /></div>}
          </Card>
          {reg && reg.status !== 'WITHDRAWN' && (
            <button type="button" onClick={() => setDispute(true)} className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink-muted hover:text-coral-700"><Flag className="size-4" aria-hidden />Report a problem with bidding</button>
          )}
        </aside>
      </div>
      <DisputeDialog auctionId={id} open={dispute} onClose={() => setDispute(false)} />
    </div>
  );
}
