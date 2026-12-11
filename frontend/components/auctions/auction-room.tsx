'use client';

import { ClockLabel, ClockValue } from '@/components/marketplace/clock';
import { countdownOf } from '@/lib/marketplace';
import { AlertTriangle, ArrowLeft, Check, Clock, Crown, Flag, Gavel, Hourglass, LogIn, SearchX, ShieldCheck, Trophy, UserPlus } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import NextLink from 'next/link';
import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { VerifyEmail } from '@/components/auth/verify-email';
import { Button, buttonStyles } from '@/components/ui/button';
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
import { Link } from '@/i18n/navigation';
import { localizePath } from '@/i18n/routing';
import { applyApiErrors, errorMessage } from '@/lib/forms';
import { etb } from '@/lib/format';
import { haptic } from '@/lib/telegram-runtime';
import { cn } from '@/lib/utils';
import { auctionsService, paymentsService } from '@/services/auctions';
import { ShareAuctionButton, ShareRow } from '@/components/telegram/share-auction-button';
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
        <NextLink href="/dashboard/payments" className="mt-2 inline-block font-semibold underline underline-offset-2">{t('infoReply')}</NextLink>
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

const nextMinOf = (a: PublicAuction) => (a.currentBidAmount ? Number(a.currentBidAmount) + Number(a.minIncrement) : Number(a.startingBid));

/**
 * Placing a bid: one confirmation, shared by the bid panel and the phone's bid bar so both open the
 * same "Are you sure?" step. A bid is binding, so it is never placed on a single tap.
 */
function useBidder(a: PublicAuction | null, onBid: () => void) {
  const t = useTranslations('room.bid');
  const toast = useToast();
  const [confirm, setConfirm] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const min = a ? nextMinOf(a) : 0;

  function ask(n: number) {
    setErr(null);
    if (!Number.isFinite(n) || n < min) { haptic.error(); setErr(t('atLeast', { amount: etb(min) })); return; }
    haptic.tap();
    setConfirm(n);
  }

  async function place() {
    if (confirm === null || !a) return;
    setBusy(true);
    try {
      await auctionsService.bid(a.id, confirm);
      haptic.success(); // a short vibration inside the Telegram Mini App; nothing elsewhere
      toast.success(t('placed', { amount: etb(confirm) }));
      setConfirm(null);
      onBid();
    } catch (e) {
      haptic.error();
      const m = errorMessage(e);
      setErr(m);
      toast.error(m);
      setConfirm(null);
      onBid();
    } finally { setBusy(false); }
  }

  return { min, confirm, cancel: () => setConfirm(null), busy, err, ask, place };
}
type Bidder = ReturnType<typeof useBidder>;

function BidDialog({ a, bidder }: { a: PublicAuction; bidder: Bidder }) {
  const t = useTranslations('room.bid');
  const tr = useTranslations('room');
  return (
    <Dialog open={bidder.confirm !== null} onClose={bidder.cancel} title={t('confirmTitle')}>
      <p className="text-ink-soft">{t('youAreBidding')}</p>
      <p className="display-wide font-display text-3xl font-extrabold tabular">{bidder.confirm !== null && etb(bidder.confirm)}</p>
      <p className="mt-2 text-sm text-ink-soft">{t('binding', { title: a.title })}</p>
      <div className="mt-6 grid grid-cols-2 gap-2 sm:flex sm:justify-end">
        <Button variant="secondary" size="lg" onClick={bidder.cancel}>{tr('cancel')}</Button>
        <Button size="lg" onClick={bidder.place} loading={bidder.busy}>{t('place')}</Button>
      </div>
    </Dialog>
  );
}

function BidPanel({ a, standing, bidder }: { a: PublicAuction; standing: Standing; bidder: Bidder }) {
  const t = useTranslations('room.bid');
  const tr = useTranslations('room');
  const ta = useTranslations('auctions');
  const [amount, setAmount] = useState('');
  const inc = Number(a.minIncrement);
  const min = bidder.min;

  const clock = countdownOf(a);
  return (
    <div className="space-y-4">
      {/* The two numbers a bidder watches, next to where they bid. */}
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
      {bidder.err && <FormAlert>{bidder.err}</FormAlert>}
      {!standing.isLeading && (
        <>
          {/* One tap on an amount goes straight to the confirmation. */}
          <p className="text-sm text-ink-soft">{tr('quick')}</p>
          <div className="grid grid-cols-3 gap-2">
            {[min, min + inc, min + inc * 4].map((v, i) => (
              <button key={v} type="button" onClick={() => bidder.ask(v)}
                className={cn('h-12 rounded-xl border px-2 text-sm font-bold tabular transition-colors', i === 0 ? 'border-blue-600 bg-blue-600 text-white hover:bg-blue-700' : 'border-line-strong bg-white hover:border-blue-300 hover:bg-blue-50')}>
                {etb(v)}
              </button>
            ))}
          </div>
          <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); bidder.ask(Number(amount || min)); }}>
            <div className="min-w-0 flex-1">
              <Field label={t('yourBid')} type="number" inputMode="decimal" min={min} step="0.01" value={amount} placeholder={String(min)} onChange={(e) => setAmount(e.target.value)} hint={t('hint', { min: etb(min), inc: etb(inc) })} />
            </div>
          </form>
          <Button size="lg" className="w-full" variant="secondary" onClick={() => bidder.ask(Number(amount || min))} leadingIcon={<Gavel className="size-4" aria-hidden />}>{t('review')}</Button>
        </>
      )}
    </div>
  );
}

function DisputeDialog({ auctionId, open, onClose }: { auctionId: string; open: boolean; onClose: () => void }) {
  const t = useTranslations('room.dispute');
  const tr = useTranslations('room');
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
        <div className="flex justify-end gap-2"><Button variant="secondary" onClick={onClose}>{tr('cancel')}</Button><Button onClick={submit} loading={busy}>{t('send')}</Button></div>
      </div>
    </Dialog>
  );
}

/** True while the element is on screen (used to hide the bid bar when the full panel is in view). */
function useInView(ref: RefObject<HTMLElement | null>) {
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([e]) => setInView(e.isIntersecting), { rootMargin: '0px 0px -30% 0px' });
    io.observe(el);
    return () => io.disconnect();
  });
  return inView;
}

type BarAction = { label: string; href?: string; onClick?: () => void; icon?: ReactNode; done?: boolean };

/**
 * Phones and tablets: the price, the clock and the one thing to do next, pinned to the bottom of the
 * screen. Hidden while the full panel is in view, and on wide screens where the panel sits alongside.
 */
function BidBar({ a, action, hidden }: { a: PublicAuction; action: BarAction | null; hidden: boolean }) {
  const ta = useTranslations('auctions');
  const clock = countdownOf(a);
  if (!action) return null;
  const btn = cn(buttonStyles(action.done ? 'secondary' : 'primary', 'lg'), 'min-w-0 shrink-0 px-5', action.done && 'pointer-events-none text-leaf-700');
  return (
    <div className={cn('fixed inset-x-0 bottom-0 z-40 border-t border-line bg-white/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-10px_30px_-18px_rgb(12_15_46/0.45)] backdrop-blur transition-transform duration-200 xl:hidden', hidden && 'translate-y-full')} aria-hidden={hidden || undefined}>
      <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-3">
        <div className="min-w-0 flex-1">
          <p className="truncate font-display text-lg font-extrabold tabular leading-tight text-coral-700">
            <span className="sr-only">{ta(a.currentBidAmount ? 'currentBid' : 'startingBid')}: </span>{etb(a.currentBidAmount ?? a.startingBid)}
          </p>
          {clock && <p className="truncate text-xs font-semibold text-ink-muted"><ClockLabel clock={clock} /> <span className="tabular text-night"><ClockValue clock={clock} /></span></p>}
        </div>
        {action.href
          ? <NextLink href={action.href} tabIndex={hidden ? -1 : undefined} className={btn}>{action.icon}{action.label}</NextLink>
          : <button type="button" tabIndex={hidden ? -1 : undefined} onClick={action.onClick} className={btn}>{action.icon}{action.label}</button>}
      </div>
    </div>
  );
}

function RoomSkeleton() {
  return (
    <div className="mx-auto max-w-6xl px-5 py-8 sm:px-8 lg:py-12" role="status">
      <Skeleton className="mb-6 h-5 w-32" />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="space-y-5">
          <Skeleton className="aspect-[16/10] w-full rounded-[1.25rem]" />
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-9 w-3/4" />
          <Skeleton className="h-28 w-full rounded-[1.25rem]" />
        </div>
        <Skeleton className="h-80 w-full rounded-[1.25rem]" />
      </div>
    </div>
  );
}

/**
 * One auction, for everyone: photos and facts, and right next to them the way to take part.
 * Visitors sign in from here and come straight back; signed-in customers register, pay the entry fee
 * and bid on this same page. There is no second "auction room" screen.
 */
export function AuctionRoom({ id }: { id: string }) {
  const t = useTranslations('room');
  const td = useTranslations('auctions.detail');
  const locale = useLocale();
  const fmt = useDateFormat();
  const { status, user } = useAuth();
  const signedIn = status === 'authenticated' && !!user;
  const toast = useToast();
  const auction = useFetch(() => auctionsService.get(id), [id]);
  const standing = useFetch(() => (signedIn ? auctionsService.standing(id) : Promise.resolve(null)), [id, signedIn]);
  const bids = useFetch(() => auctionsService.bids(id), [id]);
  const [busy, setBusy] = useState(false);
  const [dispute, setDispute] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const panelInView = useInView(panelRef);
  const a = auction.data;
  const live = a?.status === 'LIVE';
  const refresh = () => { void auction.reload(); if (signedIn) void standing.reload(); void bids.reload(); };
  const bidder = useBidder(a, refresh);
  usePolling(refresh, live ? (signedIn ? 5000 : 8000) : a?.status === 'PUBLISHED' && signedIn ? 30000 : null);

  if (auction.loading && !a) return <RoomSkeleton />;
  if (auction.notFound) {
    return (
      <div className="mx-auto max-w-xl px-5 py-20 text-center sm:px-8">
        <div className="mx-auto grid size-16 place-items-center rounded-2xl bg-blue-50 text-blue-600"><SearchX className="size-8" aria-hidden /></div>
        <h1 className="display-wide mt-5 text-2xl font-extrabold sm:text-3xl">{td('notFound')}</h1>
        <p className="mt-2 text-ink-soft">{td('notFoundBody')}</p>
        <Link href="/auctions" className={buttonStyles('primary', 'md', 'mt-6')}><ArrowLeft className="size-4" aria-hidden />{td('back')}</Link>
      </div>
    );
  }
  if (auction.error || !a) return <div className="mx-auto max-w-3xl px-5 py-16 sm:px-8"><ErrorState message={auction.error ?? t('notFound')} onRetry={auction.reload} /></div>;

  const s: Standing | null = signedIn ? standing.data ?? null : null;
  const reg = s?.registration ?? null;
  const isWinner = a.status === 'COMPLETED' && reg?.outcome === 'WON';
  // Same window the API enforces: a lot past its closing time (or registration deadline) takes no new entrants or fees.
  const now = Date.now();
  const beforeEnd = new Date(a.endsAt).getTime() > now;
  const takingPart = ['PUBLISHED', 'LIVE', 'PAUSED'].includes(a.status) && beforeEnd;
  const registrationOpen = takingPart && (!a.registrationClosesAt || new Date(a.registrationClosesAt).getTime() > now);
  const canRegister = registrationOpen && (!reg || reg.status === 'WITHDRAWN');
  const me = reg ? { number: reg.bidderNumber, username: user?.telegramUsername } : null;

  const free = Number(a.registrationFee) <= 0;
  const review = !!a.requireEligibilityReview;
  const here = localizePath(`/auctions/${a.id}`, locale);
  const signInHref = `${localizePath('/login', locale)}?next=${encodeURIComponent(here)}`;
  const registerHref = `${localizePath('/register', locale)}?next=${encodeURIComponent(here)}`;
  const toPanel = () => panelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  async function doRegister() {
    setBusy(true);
    try { await auctionsService.register(id); haptic.success(); toast.success(free && !review ? t('registeredBid') : t('registered')); refresh(); }
    catch (e) { haptic.error(); toast.error(errorMessage(e)); } finally { setBusy(false); }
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

  // What the panel shows, and the one action the phone's bid bar offers for the same state.
  let panel: ReactNode;
  let bar: BarAction | null = { label: t('bar.details'), onClick: toPanel };
  if (!signedIn || !user) {
    if (status === 'loading') {
      panel = <Skeleton className="h-32" />;
      bar = null;
    } else if (registrationOpen) {
      panel = (
        <div className="space-y-3">
          <p className="text-sm text-ink-soft">{free ? t('guest.introFree') : t('guest.intro', { fee: etb(a.registrationFee) })}</p>
          <NextLink href={signInHref} className={buttonStyles('primary', 'lg', 'w-full')}><LogIn className="size-4" aria-hidden />{t('guest.signIn')}</NextLink>
          <NextLink href={registerHref} className={buttonStyles('secondary', 'lg', 'w-full')}><UserPlus className="size-4" aria-hidden />{t('guest.create')}</NextLink>
        </div>
      );
      bar = { label: t('bar.signIn'), href: signInHref, icon: <LogIn className="size-4" aria-hidden /> };
    } else {
      panel = <p className="text-sm text-ink-soft">{t('closed')}</p>;
      bar = null;
    }
  } else if (!s) {
    panel = standing.error ? <ErrorState message={standing.error} onRetry={standing.reload} /> : <Skeleton className="h-32" />;
    bar = null;
  } else if (user.isStaff) {
    panel = <p className="text-sm text-ink-soft">{t('staff')}</p>;
    bar = null;
  } else if (canRegister && s.needsVerification) {
    // Before any payment steps: nobody should pay and then be refused.
    panel = (
      <div className="space-y-4">
        <p className="text-sm text-ink-soft">{t.rich('verifyFirst', { b: (c) => <strong className="text-night">{c}</strong> })}</p>
        <VerifyEmail user={user} onVerified={refresh} />
      </div>
    );
    bar = { label: t('bar.verify'), onClick: toPanel };
  } else if (canRegister && free) {
    panel = (
      <div className="space-y-4">
        <p className="text-sm text-ink-soft">{t('free')} {review ? t('freeReview') : t('freeBid')}</p>
        <Button size="lg" className="w-full" onClick={doRegister} loading={busy}>{t('join')}</Button>
      </div>
    );
    bar = { label: t('bar.joinFree'), onClick: busy ? undefined : doRegister };
  } else if (canRegister) {
    panel = (
      <div className="space-y-5">
        <p className="text-sm text-ink-soft">{t('payIntro', { fee: etb(a.registrationFee) })} {review ? t('payIntroReview') : t('payIntroBid')}</p>
        <PayOptions category="REGISTRATION_FEE" beforeSubmit={ensureRegistration} amount={a.registrationFee} onSubmitted={refresh} submitLabel={t('registerAndPay')} />
      </div>
    );
    bar = { label: t('bar.joinFee', { fee: etb(a.registrationFee) }), onClick: toPanel };
  } else if (!reg) {
    panel = <p className="text-sm text-ink-soft">{t('closed')}</p>;
    bar = null;
  } else if (reg.status === 'PENDING_PAYMENT') {
    const active = reg.payments.find(isLivePayment);
    const rejected = reg.payments.find((p) => p.status === 'REJECTED');
    const awaiting = reg.payments.find((p) => p.status === 'AWAITING_PAYMENT');
    if (!active && takingPart) bar = { label: t('bar.finishPayment'), onClick: toPanel };
    panel = active ? <PaymentStatusNote p={active as Payment} /> : !takingPart ? <p className="text-sm text-ink-soft">{t('closed')}</p> : (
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
    if (!(s.auctionPayment && isLivePayment(s.auctionPayment))) bar = { label: t('bar.finishPayment'), onClick: toPanel, icon: <Trophy className="size-4" aria-hidden /> };
  } else if (a.status === 'COMPLETED') {
    panel = <p className="text-sm text-ink-soft">{t('ended')} {reg.outcome === 'LOST' ? t('lost') : ''}</p>;
    bar = null;
  } else if (a.status === 'LIVE') {
    panel = <BidPanel a={a} standing={s} bidder={bidder} />;
    bar = s.isLeading
      ? { label: t('bar.leading'), done: true, icon: <Crown className="size-4" aria-hidden /> }
      : { label: t('bar.bid', { amount: etb(bidder.min) }), onClick: () => bidder.ask(bidder.min), icon: <Gavel className="size-4" aria-hidden /> };
  } else if (a.status === 'PUBLISHED') {
    panel = <p className="flex items-start gap-2 text-sm text-ink-soft"><Clock className="mt-0.5 size-4 shrink-0 text-blue-600" aria-hidden />{t('approved', { when: fmt.relative(a.startsAt) })}</p>;
  } else {
    panel = <p className="text-sm text-ink-soft">{a.status === 'PAUSED' ? t('paused') : a.status === 'CLOSED' ? t('closing') : t('cancelled')}</p>;
    bar = null;
  }

  const registered = !!reg && reg.status !== 'WITHDRAWN';
  const title = !signedIn ? td(registrationOpen ? 'join' : 'registrationClosed') : t('participation');

  return (
    <div className="mx-auto max-w-6xl px-5 py-6 sm:px-8 lg:py-12">
      <div className="mb-5 flex items-center justify-between gap-3">
        <Link href="/auctions" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-blue-700 hover:underline"><ArrowLeft className="size-4" aria-hidden />{td('back')}</Link>
        <ShareAuctionButton id={a.id} title={a.title} />
      </div>
      {/* Phones: photos and price, then the panel, then the description. Wide screens: panel alongside. */}
      <div className="grid gap-6 sm:gap-8 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="min-w-0 xl:col-start-1"><AuctionShowcase a={a} withAbout={false} /></div>
        <aside className="space-y-6 xl:sticky xl:top-24 xl:col-start-2 xl:row-span-2 xl:row-start-1 xl:self-start">
          <div ref={panelRef} id="take-part" className="scroll-mt-24">
            <Card>
              <CardHeader title={title} description={registered ? user?.telegramUsername ? t('youAreNamed', { username: user.telegramUsername }) : t('youAre', { number: reg!.bidderNumber }) : undefined} />
              <div className="space-y-5 p-5 sm:p-6">
                {s && user && !user.isStaff && (registered || canRegister) && <Stepper current={stepIndex(s, review)} review={review} />}
                {panel}
                {!registered && <p className="flex items-start gap-2 text-xs text-ink-muted"><ShieldCheck className="mt-0.5 size-4 shrink-0 text-leaf-500" aria-hidden />{td('pinWarning')}</p>}
              </div>
            </Card>
          </div>
          <Card>
            <CardHeader title={t('history')} description={live ? t('updates') : td('historyHint')} />
            {bids.data ? <BidHistory bids={bids.data} me={me} /> : <div className="p-5"><Skeleton className="h-24" /></div>}
          </Card>
          {registered && (
            <button type="button" onClick={() => setDispute(true)} className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink-muted hover:text-coral-700"><Flag className="size-4" aria-hidden />{t('report')}</button>
          )}
        </aside>
        <div className="min-w-0 space-y-6 xl:col-start-1">
          <AuctionAbout a={a} />
          <ShareRow id={a.id} title={a.title} />
        </div>
      </div>
      <BidBar a={a} action={bar} hidden={panelInView} />
      <BidDialog a={a} bidder={bidder} />
      {registered && <DisputeDialog auctionId={id} open={dispute} onClose={() => setDispute(false)} />}
    </div>
  );
}
