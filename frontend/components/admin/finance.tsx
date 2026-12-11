'use client';

import { AlertTriangle, ArrowLeft, CheckCircle2, Flag, Receipt, RotateCcw, Search, ShieldCheck, UserPlus } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Pagination } from '@/components/dashboard/pagination';
import { Button } from '@/components/ui/button';
import { FilterSelect, Tabs } from '@/components/ui/form-controls';
import { Card, EmptyState, ErrorState, Skeleton } from '@/components/ui/primitives';
import { Detail, StatusBadge, Timeline } from '@/components/ui/status';
import { useAdmin } from '@/hooks/use-admin';
import { useFetch } from '@/hooks/use-fetch';
import { CATEGORY_LABEL, etb, humanize, statusInfo } from '@/lib/format';
import { cn, formatDate, timeAgo } from '@/lib/utils';
import { adminService } from '@/services/admin';
import type { AdminPayment, Refund, TimelineEvent } from '@/types/admin';
import { ActionDialog, AdminHeader, DataTable, Gate, SearchBox, SectionCard, Toolbar, useAction } from './ui';

const eventTone = (t: string) => (/APPROVED|COMPLETED/.test(t) ? 'good' : /REJECTED|REOPENED/.test(t) ? 'bad' : 'neutral') as 'good' | 'bad' | 'neutral';
const toTimeline = (events: TimelineEvent[] = []) => events.map((e) => ({ id: e.id, title: humanize(e.type), note: e.note, who: e.actor?.fullName ?? (/^(CHAPA_|CHECKOUT_EXPIRED|CHECKOUT_FAILED)/.test(e.type) ? 'Chapa (automatic)' : 'Customer'), when: e.createdAt, tone: eventTone(e.type) }));

// ------------------------------------------------------------------ registrations (eligibility)

export function RegistrationQueue() {
  const { can } = useAdmin();
  const [status, setStatus] = useState('APPROVED');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [deciding, setDeciding] = useState<{ id: string; approve: boolean; name: string; revoke?: boolean } | null>(null);
  const { data, error, loading, reload } = useFetch(() => adminService.registrations({ status, q, page, limit: 20 }), [status, q, page]);
  return (
    <Gate any={['registrations.read']}>
      <AdminHeader eyebrow="Customer Registration & Verification" title="Registrations" description="Customers are approved to bid automatically once Finance verifies their fee. Revoke a bidder if something is wrong; only lots marked for manual review wait here for approval." />
      <Card>
        <Toolbar>
          <Tabs label="Registration status" value={status} onChange={(v) => { setStatus(v); setPage(1); }} tabs={[
            { value: 'APPROVED', label: 'Approved bidders' }, { value: 'PAYMENT_VERIFIED', label: 'Needs manual review' }, { value: 'PENDING_PAYMENT', label: 'Awaiting payment' }, { value: 'REJECTED', label: 'Rejected or revoked' }, { value: '', label: 'All' },
          ]} />
          <SearchBox placeholder="Customer name, email or phone" onSearch={(v) => { setQ(v); setPage(1); }} />
        </Toolbar>
        <DataTable rows={data?.items} loading={loading} error={error} onRetry={reload}
          empty={<EmptyState icon={<ShieldCheck className="size-7" aria-hidden />} title="Nothing here">{status === 'PAYMENT_VERIFIED' ? 'Only lots marked “Require manual eligibility review” wait here.' : 'Registrations appear here as customers join auctions.'}</EmptyState>}
          columns={[
            { key: 'who', header: 'Customer', cell: (r: any) => <span><Link href={`/admin/customers/${r.user.id}`} className="font-bold hover:underline" onClick={(e) => e.stopPropagation()}>{r.user.fullName}</Link><span className="block text-xs text-ink-muted">{r.user.phone} · joined {formatDate(r.user.createdAt)}</span></span> },
            { key: 'auction', header: 'Auction', cell: (r: any) => <span><span className="block font-semibold">{r.auction.title}</span><span className="text-xs text-ink-muted">Bidder #{r.bidderNumber} · fee {etb(r.auction.registrationFee)}</span></span> },
            { key: 'pay', header: 'Fee payment', hideOnMobile: true, cell: (r: any) => r.payments[0] ? <span className="text-xs"><StatusBadge status={r.payments[0].status} context="payment" /><span className="mt-1 block font-mono">{r.payments[0].reference}</span>{r.payments[0].decidedBy && <span className="block text-ink-muted">by {r.payments[0].decidedBy.fullName}</span>}</span> : '—' },
            { key: 'status', header: 'Status', cell: (r: any) => <StatusBadge status={r.status} /> },
            { key: 'actions', header: '', cell: (r: any) => r.status === 'PAYMENT_VERIFIED' && can('registrations.approve') ? (
              <div className="flex justify-end gap-2">
                <Button size="sm" onClick={() => setDeciding({ id: r.id, approve: true, name: r.user.fullName })}>Approve</Button>
                <Button size="sm" variant="dangerOutline" onClick={() => setDeciding({ id: r.id, approve: false, name: r.user.fullName })}>Reject</Button>
              </div>)
              : r.status === 'APPROVED' && can('registrations.approve') && !['COMPLETED', 'CANCELLED'].includes(r.auction.status)
                ? <div className="flex items-center justify-end gap-3"><span className="text-xs text-ink-muted">{r.eligibilityDecidedBy ? `by ${r.eligibilityDecidedBy.fullName}` : 'Automatic'}</span><Button size="sm" variant="dangerOutline" onClick={() => setDeciding({ id: r.id, approve: false, name: r.user.fullName, revoke: true })}>Revoke</Button></div>
                : r.eligibilityDecidedBy ? <span className="text-xs text-ink-muted">by {r.eligibilityDecidedBy.fullName}</span> : r.status === 'APPROVED' ? <span className="text-xs text-ink-muted">Automatic</span> : null },
          ]} />
        {data && <Pagination page={page} limit={20} total={data.total} onPage={setPage} />}
      </Card>
      <ActionDialog open={!!deciding} onClose={() => setDeciding(null)}
        title={deciding?.approve ? `Approve ${deciding?.name} to bid` : deciding?.revoke ? `Revoke ${deciding?.name}` : `Reject ${deciding?.name}`}
        description={deciding?.approve ? 'They will be able to bid as soon as bidding opens.' : `${deciding?.revoke ? 'They can no longer bid in this auction. Not possible once they have bid — void their bids first. ' : ''}The customer is notified and their verified fee is opened for refund.`}
        fields={[{ name: 'note', label: deciding?.approve ? 'Note' : 'Reason (shown to the customer)', type: 'textarea', required: !deciding?.approve }]}
        submitLabel={deciding?.approve ? 'Approve eligibility' : deciding?.revoke ? 'Revoke bidder' : 'Reject registration'} variant={deciding?.approve ? 'primary' : 'danger'}
        onSubmit={async (v) => { await adminService.decideRegistration(deciding!.id, deciding!.approve, v.note); void reload(); }} />
    </Gate>
  );
}

// ------------------------------------------------------------------ payments queue

export function PaymentQueue() {
  const params = useSearchParams();
  const [status, setStatus] = useState('OPEN');
  const [assigned, setAssigned] = useState(params.get('assigned') ?? 'any');
  const [category, setCategory] = useState('');
  const [flagged, setFlagged] = useState('');
  const [provider, setProvider] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const apiStatus = status === 'OPEN' ? '' : status;
  const { data, error, loading, reload } = useFetch(() => adminService.payments({ status: apiStatus, assigned, category, flagged, provider, q, page, limit: 25 }), [apiStatus, assigned, category, flagged, provider, q, page]);
  const rows = status === 'OPEN' ? data?.items.filter((p) => ['PENDING_VERIFICATION', 'UNDER_REVIEW', 'INFO_REQUIRED'].includes(p.status)) : data?.items;

  return (
    <Gate any={['payments.read']}>
      <AdminHeader eyebrow="Finance & Payment Verification" title="Payments" description="Manual Telebirr submissions are claims until a finance officer matches them against Mella’s Telebirr statement. Online Chapa payments are confirmed automatically with Chapa; only unusual ones land here. Oldest first." />
      <Card>
        <Toolbar>
          <Tabs label="Payment status" value={status} onChange={(v) => { setStatus(v); setPage(1); }} tabs={[
            { value: 'OPEN', label: 'Open' }, { value: 'PENDING_VERIFICATION', label: 'Pending' }, { value: 'UNDER_REVIEW', label: 'Under review' }, { value: 'INFO_REQUIRED', label: 'Info required' }, { value: 'APPROVED', label: 'Verified' }, { value: 'REJECTED', label: 'Rejected' }, { value: 'AWAITING_PAYMENT', label: 'Online · not paid yet' }, { value: 'EXPIRED', label: 'Online · not completed' },
          ]} />
        </Toolbar>
        <Toolbar>
          <SearchBox placeholder="Reference, phone or name" onSearch={(v) => { setQ(v); setPage(1); }} />
          <FilterSelect label="Assignment" value={assigned} onChange={(v) => { setAssigned(v); setPage(1); }} options={[{ value: 'any', label: 'Anyone' }, { value: 'me', label: 'Assigned to me' }, { value: 'unassigned', label: 'Unassigned' }]} />
          <FilterSelect label="Category" value={category} onChange={(v) => { setCategory(v); setPage(1); }} options={[{ value: '', label: 'All categories' }, { value: 'REGISTRATION_FEE', label: 'Registration fees' }, { value: 'AUCTION_PAYMENT', label: 'Auction payments' }]} />
          <FilterSelect label="Method" value={provider} onChange={(v) => { setProvider(v); setPage(1); }} options={[{ value: '', label: 'All methods' }, { value: 'TELEBIRR_MANUAL', label: 'Telebirr (manual)' }, { value: 'CHAPA', label: 'Chapa (online)' }]} />
          <FilterSelect label="Risk" value={flagged} onChange={(v) => { setFlagged(v); setPage(1); }} options={[{ value: '', label: 'Any risk' }, { value: 'true', label: 'Flagged only' }]} />
        </Toolbar>
        <DataTable rows={rows} loading={loading} error={error} onRetry={reload} rowHref={(p) => `/admin/payments/${p.id}`}
          empty={<EmptyState icon={<Receipt className="size-7" aria-hidden />} title="Queue is clear">No payments match these filters.</EmptyState>}
          columns={[
            { key: 'ref', header: 'Reference', cell: (p) => <span><span className="font-mono font-bold">{p.reference}</span>{!!p.riskFlags?.length && <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-coral-50 px-2 text-xs font-bold text-coral-700"><Flag className="size-3" aria-hidden />{p.riskFlags.length}</span>}<span className="block text-xs text-ink-muted">{CATEGORY_LABEL[p.category]}{p.provider === 'CHAPA' && <span className="ml-1.5 rounded-full bg-blue-50 px-1.5 font-bold text-blue-700">Chapa</span>}</span></span> },
            { key: 'who', header: 'Customer', cell: (p) => <span><b>{p.user.fullName}</b><span className="block text-xs text-ink-muted">{p.provider === 'CHAPA' ? `online${p.paymentMethod ? ` · ${p.paymentMethod}` : ''}` : `from ${p.senderPhone}`}</span></span> },
            { key: 'amount', header: 'Amount', cell: (p) => <span className="tabular"><b>{etb(p.submittedAmount)}</b>{p.submittedAmount !== p.expectedAmount && <span className="block text-xs text-coral-700">due {etb(p.expectedAmount)}</span>}</span> },
            { key: 'when', header: 'Submitted', hideOnMobile: true, cell: (p) => <span className="text-xs">{timeAgo(p.submittedAt)}</span> },
            { key: 'assignee', header: 'Verifier', hideOnMobile: true, cell: (p) => <span className="text-xs">{p.assignedTo?.fullName ?? <span className="text-ink-muted">Unassigned</span>}</span> },
            { key: 'status', header: 'Status', cell: (p) => <StatusBadge status={p.status} context="payment" /> },
          ]} />
        {data && <Pagination page={page} limit={25} total={data.total} onPage={setPage} />}
      </Card>
    </Gate>
  );
}

// ------------------------------------------------------------------ payment detail

function ReferenceCheck() {
  const [ref, setRef] = useState('');
  const [result, setResult] = useState<Awaited<ReturnType<typeof adminService.checkReference>> | null>(null);
  return (
    <SectionCard title="Look up a reference" description="Check whether a Telebirr number has been used before.">
      <form className="flex gap-2 p-5" onSubmit={async (e) => { e.preventDefault(); if (ref.trim().length >= 4) setResult(await adminService.checkReference(ref.trim()).catch(() => null)); }}>
        <label htmlFor="ref-check" className="sr-only">Reference</label>
        <input id="ref-check" value={ref} onChange={(e) => setRef(e.target.value)} placeholder="CHK…" className="h-10 flex-1 rounded-lg border border-line-strong px-3 font-mono text-sm uppercase focus:border-blue-500 focus:outline-none focus:ring-4 focus:ring-blue-500/15" />
        <Button type="submit" variant="secondary" leadingIcon={<Search className="size-4" aria-hidden />}>Check</Button>
      </form>
      {result && (
        <p className="border-t border-line px-5 py-3 text-sm">
          <span className="font-mono font-bold">{result.reference}</span>{' '}
          {result.payment ? <>already used by <b>{result.payment.user.fullName}</b> ({statusInfo(result.payment.status, 'payment').label})</> : result.refund ? 'is recorded as a refund transfer' : 'has not been used'}
          {!result.plausible && <span className="block text-coral-700">Unusual format for a Telebirr transaction number.</span>}
        </p>
      )}
    </SectionCard>
  );
}

export function PaymentDetail({ id }: { id: string }) {
  const { can, me } = useAdmin();
  const { data: p, error, loading, reload } = useFetch(() => adminService.payment(id), [id]);
  const [dialog, setDialog] = useState<null | 'approve' | 'reject' | 'info' | 'assign' | 'reopen'>(null);
  const staff = useFetch(() => (can('payments.assign') ? adminService.assignable('payments.verify') : Promise.resolve([])));
  const { busy, run } = useAction();
  if (loading && !p) return <Skeleton className="h-96" />;
  if (error || !p) return <ErrorState message={error ?? 'Not found'} onRetry={reload} />;

  const mine = p.assignedTo?.id === me?.user.id;
  const canVerify = can('payments.verify') && p.userId !== me?.user.id;
  const underpaid = Number(p.submittedAmount) < Number(p.expectedAmount);
  const online = p.provider === 'CHAPA';

  return (
    <Gate any={['payments.read']}>
      <Link href="/admin/payments" className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-blue-700 hover:underline"><ArrowLeft className="size-4" aria-hidden />Payments</Link>
      <AdminHeader eyebrow={CATEGORY_LABEL[p.category]} title={p.reference} description={`${p.user.fullName} · ${p.auction?.title ?? ''}`}
        action={<>
          {canVerify && ['PENDING_VERIFICATION', 'UNDER_REVIEW'].includes(p.status) && !p.assignedTo && <Button onClick={() => run('claim', () => adminService.paymentAction(id, 'claim'), 'Assigned to you.', reload)} loading={busy === 'claim'}>Start verification</Button>}
          {can('payments.assign') && ['PENDING_VERIFICATION', 'UNDER_REVIEW'].includes(p.status) && <Button variant="secondary" onClick={() => setDialog('assign')} leadingIcon={<UserPlus className="size-4" aria-hidden />}>Assign</Button>}
          {p.status === 'UNDER_REVIEW' && (mine || can('payments.assign')) && <Button variant="ghost" onClick={() => run('release', () => adminService.paymentAction(id, 'release'), 'Released back to the queue.', reload)}>Release</Button>}
          {can('payments.reopen') && ['APPROVED', 'REJECTED'].includes(p.status) && <Button variant="secondary" onClick={() => setDialog('reopen')}>Request reopen</Button>}
        </>} />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="space-y-6">
          <SectionCard title={online ? 'Paid online through Chapa' : 'Submitted by the customer'} description={online ? (p.status === 'APPROVED' && !p.decidedBy ? 'Confirmed automatically with Chapa’s verify API: the amount matched and nothing else was paid for this item.' : 'Settled from Chapa’s own records, never from what the browser reports.') : undefined} action={<StatusBadge status={p.status} context="payment" />}>
            <dl className="grid grid-cols-2 gap-5 p-5 md:grid-cols-3">
              <Detail label={online ? 'Mella reference' : 'Telebirr reference'} mono>{p.reference}</Detail>
              {online ? <>
                <Detail label="Chapa reference" mono>{p.providerRef ?? '—'}</Detail>
                <Detail label="Paid with">{p.paymentMethod ?? '—'}</Detail>
              </> : <>
                <Detail label="Sender phone" mono>{p.senderPhone}</Detail>
                <Detail label="Transfer date">{formatDate(p.transactionDate, true)}</Detail>
              </>}
              <Detail label={online ? 'Amount paid' : 'Amount submitted'}><span className={underpaid ? 'text-coral-700' : ''}>{etb(p.submittedAmount)}</span></Detail>
              <Detail label="Amount due">{etb(p.expectedAmount)}</Detail>
              <Detail label="Submitted">{formatDate(p.submittedAt, true)}{p.resubmissions ? ` · resubmitted ${p.resubmissions}×` : ''}</Detail>
              <Detail label="Customer account">{p.user.phone}<span className="block text-xs font-normal text-ink-muted">{p.user.email}</span></Detail>
              <Detail label="Registration">{p.registration ? <>Bidder #{p.registration.bidderNumber} · <StatusBadge status={p.registration.status} /></> : '—'}</Detail>
              <Detail label="Verifier">{p.assignedTo?.fullName ?? 'Unassigned'}</Detail>
            </dl>
            {p.customerNote && <p className="mx-5 mb-5 rounded-lg bg-paper px-3 py-2 text-sm"><b>Customer note:</b> {p.customerNote}</p>}
            {p.infoRequest && p.status === 'INFO_REQUIRED' && <p className="mx-5 mb-5 rounded-lg bg-coral-50 px-3 py-2 text-sm text-coral-700"><b>Waiting for the customer:</b> {p.infoRequest}</p>}
          </SectionCard>

          {!!p.riskDetails?.length && (
            <SectionCard title="Risk signals" description="Signals to check carefully. They never approve or reject anything by themselves.">
              <ul className="divide-y divide-line">{p.riskDetails.map((r) => <li key={r.flag} className="flex items-start gap-3 px-5 py-3 text-sm"><AlertTriangle className="mt-0.5 size-4 shrink-0 text-coral-500" aria-hidden />{r.description}</li>)}</ul>
            </SectionCard>
          )}

          {p.status === 'UNDER_REVIEW' && mine && (
            <SectionCard title="Your decision" description={online ? 'Find this transaction in the Chapa dashboard (search the Mella reference) before deciding. If it duplicates another payment, approve or reject it and open a refund.' : 'Open Mella’s Telebirr statement and find this transaction before deciding.'}>
              <div className="flex flex-wrap gap-2 p-5">
                {can('payments.approve') && <Button onClick={() => setDialog('approve')} disabled={underpaid} leadingIcon={<CheckCircle2 className="size-4" aria-hidden />}>Verify payment</Button>}
                <Button variant="secondary" onClick={() => setDialog('info')}>Request information</Button>
                {can('payments.reject') && <Button variant="dangerOutline" onClick={() => setDialog('reject')}>Reject</Button>}
                {underpaid && <p className="w-full text-sm text-coral-700">Less than the amount due was submitted: request the balance or reject.</p>}
                {(!can('payments.approve') || !can('payments.reject')) && <p className="w-full text-sm text-ink-muted">You can check this payment, but {!can('payments.approve') && !can('payments.reject') ? 'approving or rejecting it needs' : !can('payments.approve') ? 'approving it needs' : 'rejecting it needs'} a permission you have not been given. Request information or release it to a colleague.</p>}
              </div>
            </SectionCard>
          )}

          <SectionCard title="Verification history" description="Append-only: entries can never be edited or removed.">
            <div className="p-5"><Timeline items={toTimeline(p.events)} /></div>
          </SectionCard>
        </div>
        <div className="space-y-6">
          <ReferenceCheck />
          <SectionCard title="Same sender phone" description="Other submissions from this number.">
            {p.sameSender?.length ? (
              <ul className="divide-y divide-line text-sm">{p.sameSender.map((x) => (
                <li key={x.id}><Link href={`/admin/payments/${x.id}`} className="flex justify-between gap-2 px-5 py-2.5 hover:bg-paper"><span><span className="font-mono">{x.reference}</span><span className="block text-xs text-ink-muted">{x.user.fullName}</span></span><StatusBadge status={x.status} context="payment" /></Link></li>
              ))}</ul>
            ) : <p className="px-5 py-4 text-sm text-ink-muted">None.</p>}
          </SectionCard>
          {!!p.refunds?.length && (
            <SectionCard title="Refunds">
              <ul className="divide-y divide-line text-sm">{p.refunds.map((r) => <li key={r.id}><Link href={`/admin/refunds/${r.id}`} className="flex justify-between px-5 py-2.5 hover:bg-paper"><span>{etb(r.approvedAmount ?? r.requestedAmount)}</span><StatusBadge status={r.status} context="refund" /></Link></li>)}</ul>
            </SectionCard>
          )}
        </div>
      </div>

      <ActionDialog open={dialog === 'approve'} onClose={() => setDialog(null)} title="Verify this payment" description="You are confirming that the money arrived in Mella’s Telebirr account. This is recorded under your name."
        fields={[
          { name: 'referenceConfirmed', label: `I found transaction ${p.reference} in the Telebirr statement`, type: 'checkbox', required: true },
          { name: 'amountConfirmed', label: `The amount received is ${etb(p.submittedAmount)}`, type: 'checkbox', required: true },
          { name: 'senderConfirmed', label: `It was sent from ${p.senderPhone}`, type: 'checkbox', required: true },
          { name: 'note', label: 'Verification note', type: 'textarea', required: true },
        ]} submitLabel="Verify payment" onSubmit={async (v) => { await adminService.paymentAction(id, 'approve', v); void reload(); }} />
      <ActionDialog open={dialog === 'reject'} onClose={() => setDialog(null)} title="Reject this payment" description="The customer is told why and can submit a different transfer. This reference can never be used again."
        fields={[{ name: 'note', label: 'Reason (shown to the customer)', type: 'textarea', required: true }]} submitLabel="Reject payment" variant="danger"
        onSubmit={async (v) => { await adminService.paymentAction(id, 'reject', v); void reload(); }} />
      <ActionDialog open={dialog === 'info'} onClose={() => setDialog(null)} title="Ask the customer for information" description="The payment comes back to you once they reply."
        fields={[{ name: 'note', label: 'Your question', type: 'textarea', required: true }]} submitLabel="Send request"
        onSubmit={async (v) => { await adminService.paymentAction(id, 'request-info', v); void reload(); }} />
      <ActionDialog open={dialog === 'assign'} onClose={() => setDialog(null)} title="Assign verification"
        fields={[{ name: 'userId', label: 'Finance officer', type: 'select', required: true, options: (staff.data ?? []).filter((s) => s.id !== p.userId).map((s) => ({ value: s.id, label: s.fullName })) }]} submitLabel="Assign"
        onSubmit={async (v) => { await adminService.paymentAction(id, 'assign', v); void reload(); }} />
      <ActionDialog open={dialog === 'reopen'} onClose={() => setDialog(null)} title="Request to reopen" description="A second approver must agree. If approved, the payment returns to the queue and must be verified by someone other than the original verifier."
        fields={[{ name: 'reason', label: 'Why should it be reopened?', type: 'textarea', required: true }]} submitLabel="Send for approval"
        onSubmit={async (v) => { await adminService.paymentAction(id, 'reopen-request', v); void reload(); }} />
    </Gate>
  );
}

// ------------------------------------------------------------------ refunds

const REFUND_FLOW = [
  { key: 'REQUESTED', label: 'Requested' }, { key: 'UNDER_REVIEW', label: 'Reviewed' }, { key: 'APPROVED', label: 'Approved' },
  { key: 'PROCESSING', label: 'Transferred' }, { key: 'COMPLETED', label: 'Verified & completed' },
];

/** Sent (or to be sent) back through Chapa, rather than by hand in Telebirr. */
const viaChapa = (r: Refund) => r.method === 'CHAPA' || (r.method !== 'MANUAL' && r.payment?.provider === 'CHAPA');

export function RefundQueue() {
  const [status, setStatus] = useState('');
  const [mine, setMine] = useState('any');
  const [page, setPage] = useState(1);
  const { data, error, loading, reload } = useFetch(() => adminService.refunds({ status, mine, page, limit: 25 }), [status, mine, page]);
  return (
    <Gate any={['refunds.read']}>
      <AdminHeader eyebrow="Refund Management" title="Refunds" description="Each refund is reviewed and approved by different people. Online (Chapa) payments are then sent back through Chapa, which confirms them; Telebirr payments are transferred by hand and verified by a colleague." />
      <Card>
        <Toolbar>
          <Tabs label="Refund status" value={status} onChange={(v) => { setStatus(v); setPage(1); }} tabs={[{ value: '', label: 'All' }, ...REFUND_FLOW.map((s) => ({ value: s.key, label: statusInfo(s.key, 'refund').label })), { value: 'REJECTED', label: 'Rejected' }]} />
          <FilterSelect label="Mine" value={mine} onChange={setMine} options={[{ value: 'any', label: 'Everything I can see' }, { value: 'me', label: 'Ones I worked on' }]} />
        </Toolbar>
        <DataTable rows={data?.items} loading={loading} error={error} onRetry={reload} rowHref={(r) => `/admin/refunds/${r.id}`}
          empty={<EmptyState icon={<RotateCcw className="size-7" aria-hidden />} title="No refunds here" />}
          columns={[
            { key: 'who', header: 'Customer', cell: (r: Refund) => <span><b>{r.user?.fullName}</b><span className="block text-xs text-ink-muted">{viaChapa(r) ? 'back through Chapa' : `to ${r.destinationPhone}`}</span></span> },
            { key: 'amount', header: 'Amount', cell: (r: Refund) => <b className="tabular">{etb(r.approvedAmount ?? r.requestedAmount)}</b> },
            { key: 'origin', header: 'Reason', hideOnMobile: true, cell: (r: Refund) => <span className="line-clamp-2 text-xs text-ink-soft">{r.origin === 'AUCTION_CANCELLED' ? 'Auction cancelled' : r.reason}</span> },
            { key: 'when', header: 'Opened', hideOnMobile: true, cell: (r: Refund) => <span className="text-xs">{timeAgo(r.createdAt)}</span> },
            { key: 'status', header: 'Step', cell: (r: Refund) => <StatusBadge status={r.status} context="refund" /> },
          ]} />
        {data && <Pagination page={page} limit={25} total={data.total} onPage={setPage} />}
      </Card>
    </Gate>
  );
}

export function RefundDetail({ id }: { id: string }) {
  const { can, me } = useAdmin();
  const { data: r, error, loading, reload } = useFetch(() => adminService.refund(id), [id]);
  const [dialog, setDialog] = useState<null | 'review' | 'approve' | 'reject' | 'transfer' | 'complete'>(null);
  const { busy, run } = useAction();
  if (loading && !r) return <Skeleton className="h-96" />;
  if (error || !r) return <ErrorState message={error ?? 'Not found'} onRetry={reload} />;
  const uid = me?.user.id;
  const chapaPayment = r.payment?.provider === 'CHAPA';
  const chapa = viaChapa(r);
  const sentByChapa = r.method === 'CHAPA' && r.status !== 'APPROVED';
  // The last time Chapa refused this refund (it went back to APPROVED), if that is where it stands.
  const lastEvent = r.events?.[r.events.length - 1];
  const chapaRefused = r.status === 'APPROVED' && lastEvent?.type === 'CHAPA_REFUND_FAILED' ? lastEvent : null;
  const step = r.status === 'REJECTED' ? -1 : REFUND_FLOW.findIndex((s) => s.key === r.status) + (r.status === 'PROCESSING' && r.transferRecordedAt ? 0 : 0);
  const iWorked = (x?: { id: string } | null) => !!x && x.id === uid;

  // What this person can do next — mirrors the server's separation-of-duties rules.
  const next = (() => {
    if (r.user?.id === uid) return null;
    if (r.status === 'REQUESTED' && can('refunds.review') && !(r.origin === 'STAFF' && iWorked(r.requestedBy))) return 'start-review';
    if (r.status === 'UNDER_REVIEW' && !r.reviewedAt && iWorked(r.reviewer)) return 'review';
    if (r.status === 'UNDER_REVIEW' && r.reviewedAt && can('refunds.approve') && !iWorked(r.reviewer) && !iWorked(r.requestedBy)) return 'decide';
    if (r.status === 'APPROVED' && can('refunds.process') && !iWorked(r.approver) && !iWorked(r.requestedBy)) return 'start-processing';
    if (r.status === 'PROCESSING' && r.method === 'CHAPA') return can('refunds.process') ? 'check-chapa' : null;
    if (r.status === 'PROCESSING' && !r.transferRecordedAt && iWorked(r.processor)) return 'transfer';
    if (r.status === 'PROCESSING' && r.transferRecordedAt && can('refunds.verify_transfer') && !iWorked(r.processor)) return 'complete';
    return null;
  })();

  return (
    <Gate any={['refunds.read']}>
      <Link href="/admin/refunds" className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-blue-700 hover:underline"><ArrowLeft className="size-4" aria-hidden />Refunds</Link>
      <AdminHeader eyebrow="Refund" title={`${etb(r.approvedAmount ?? r.requestedAmount)} to ${r.user?.fullName}`} description={r.reason} />

      <Card className="mb-6 p-5">
        {r.status === 'REJECTED' ? <p className="font-semibold text-coral-700">Rejected by {r.approver?.fullName}: {r.rejectionReason}</p> : (
          <ol className="grid gap-3 sm:grid-cols-5">
            {REFUND_FLOW.map((s, i) => {
              const done = i < step || r.status === 'COMPLETED' || (s.key === 'UNDER_REVIEW' && !!r.reviewedAt) || (s.key === 'PROCESSING' && !!r.transferRecordedAt);
              const who = [r.requestedBy, r.reviewer, r.approver, r.processor, r.completedBy ?? (sentByChapa && r.status === 'COMPLETED' ? { fullName: 'Chapa' } : null)][i];
              const label = sentByChapa && s.key === 'PROCESSING' ? 'Sent to Chapa' : sentByChapa && s.key === 'COMPLETED' ? 'Confirmed by Chapa' : s.label;
              return (
                <li key={s.key} className={cn('rounded-xl border p-3', done ? 'border-leaf-500/40 bg-leaf-50' : i === step ? 'border-blue-300 bg-blue-50' : 'border-line')}>
                  <p className="text-xs font-bold uppercase tracking-wide text-ink-muted">Step {i + 1}</p>
                  <p className="font-bold">{label}</p>
                  <p className="text-xs text-ink-soft">{who?.fullName ?? (i === 0 && r.origin === 'CUSTOMER' ? 'Customer' : '—')}</p>
                </li>
              );
            })}
          </ol>
        )}
        {chapaRefused && <p className="mt-4 rounded-lg bg-coral-50 px-3 py-2 text-sm text-coral-700"><b>Chapa did not send this refund:</b> {chapaRefused.note ?? 'no reason given'}. Try again, or pay it by hand in Telebirr.</p>}
        {r.status === 'PROCESSING' && r.method === 'CHAPA' && (
          <p className="mt-4 rounded-lg bg-blue-50 px-3 py-2 text-sm text-ink-soft">
            Chapa is sending this refund{r.providerRef ? <> (reference <span className="font-mono">{r.providerRef}</span>)</> : ''}{r.providerStatus ? `, status ${r.providerStatus}` : ''}. Mella asks Chapa every few minutes and completes it when Chapa confirms.{r.providerCheckedAt ? ` Last checked ${timeAgo(r.providerCheckedAt)}.` : ''}
          </p>
        )}
        {next && (
          <div className="mt-5 flex flex-wrap gap-2 border-t border-line pt-5">
            {next === 'start-review' && <Button onClick={() => run('sr', () => adminService.refundAction(id, 'start-review'), 'You are reviewing this refund.', reload)} loading={busy === 'sr'}>Start review</Button>}
            {next === 'review' && <Button onClick={() => setDialog('review')}>Submit review</Button>}
            {next === 'decide' && <><Button onClick={() => setDialog('approve')}>Approve refund</Button><Button variant="dangerOutline" onClick={() => setDialog('reject')}>Reject</Button></>}
            {next === 'start-processing' && chapaPayment && <>
              <Button onClick={() => run('sp', () => adminService.refundAction(id, 'start-processing', { method: 'CHAPA' }), 'Sent to Chapa.', reload)} loading={busy === 'sp'}>Refund through Chapa</Button>
              <Button variant="secondary" onClick={() => run('spm', () => adminService.refundAction(id, 'start-processing', { method: 'MANUAL' }), 'You are processing this refund by hand.', reload)} loading={busy === 'spm'}>Pay by hand instead</Button>
            </>}
            {next === 'start-processing' && !chapaPayment && <Button onClick={() => run('sp', () => adminService.refundAction(id, 'start-processing'), 'You are processing this refund.', reload)} loading={busy === 'sp'}>I will transfer it</Button>}
            {next === 'check-chapa' && <Button variant="secondary" onClick={() => run('cc', () => adminService.refundAction(id, 'check-chapa'), 'Checked with Chapa.', reload)} loading={busy === 'cc'}>Check with Chapa now</Button>}
            {next === 'transfer' && <Button onClick={() => setDialog('transfer')}>Record Telebirr transfer</Button>}
            {next === 'complete' && <Button onClick={() => setDialog('complete')} leadingIcon={<CheckCircle2 className="size-4" aria-hidden />}>Verify & complete</Button>}
          </div>
        )}
      </Card>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <SectionCard title="Details" action={<StatusBadge status={r.status} context="refund" />}>
          <dl className="grid grid-cols-2 gap-5 p-5 md:grid-cols-3">
            <Detail label="Original reference" mono>{r.originalReference}</Detail>
            <Detail label="Original amount">{etb(r.originalAmount)}</Detail>
            <Detail label="Requested">{etb(r.requestedAmount)}</Detail>
            <Detail label="Recommended">{etb(r.recommendedAmount)}</Detail>
            <Detail label="Approved">{etb(r.approvedAmount)}</Detail>
            <Detail label="Origin">{humanize(r.origin)}</Detail>
            {chapa ? <>
              <Detail label="Paid with">Chapa{r.payment?.paymentMethod ? ` · ${r.payment.paymentMethod}` : ''}</Detail>
              <Detail label="Goes back to">The account or wallet they paid from</Detail>
              <Detail label="Chapa refund reference" mono>{r.providerRef ?? r.transferReference}</Detail>
            </> : <>
              <Detail label="Customer Telebirr phone" mono>{r.customerPhone}</Detail>
              <Detail label="Destination phone" mono>{r.destinationPhone}</Detail>
              <Detail label="Transfer reference" mono>{r.transferReference}</Detail>
            </>}
            <Detail label="Transferred at">{r.transferredAt ? formatDate(r.transferredAt, true) : '—'}</Detail>
            <Detail label="Completed">{r.completedAt ? formatDate(r.completedAt, true) : '—'}</Detail>
            <Detail label="Payment">{r.payment && <Link href={`/admin/payments/${r.payment.id}`} className="text-blue-700 hover:underline">{CATEGORY_LABEL[r.payment.category]}</Link>}</Detail>
          </dl>
          {r.reviewNote && <p className="mx-5 mb-3 rounded-lg bg-paper px-3 py-2 text-sm"><b>Review:</b> {r.reviewNote}</p>}
          {r.approvalNote && <p className="mx-5 mb-5 rounded-lg bg-paper px-3 py-2 text-sm"><b>Approval:</b> {r.approvalNote}</p>}
        </SectionCard>
        <SectionCard title="History" description="Append-only audit of every step.">
          <div className="p-5"><Timeline items={toTimeline(r.events)} /></div>
        </SectionCard>
      </div>

      <ActionDialog open={dialog === 'review'} onClose={() => setDialog(null)} title="Submit your review" description="Another person decides; your recommendation guides them."
        fields={[{ name: 'recommendation', label: 'Recommendation', type: 'select', required: true, options: [{ value: 'APPROVE', label: 'Approve' }, { value: 'REJECT', label: 'Reject' }] }, { name: 'recommendedAmount', label: r.refundableAmount && Number(r.refundableAmount) < Number(r.originalAmount) ? `Recommended amount (ETB, at most ${r.refundableAmount}: Chapa’s fee is not refunded)` : 'Recommended amount (ETB)', type: 'number', defaultValue: r.requestedAmount }, { name: 'note', label: 'Review notes', type: 'textarea', required: true }]}
        submitLabel="Submit review" onSubmit={async (v) => { await adminService.refundAction(id, 'review', v); void reload(); }} />
      <ActionDialog open={dialog === 'approve'} onClose={() => setDialog(null)} title="Approve refund" description={`At most ${etb(r.refundableAmount ?? r.originalAmount)}${r.refundableAmount && Number(r.refundableAmount) < Number(r.originalAmount) ? ' (Chapa’s transaction fee is not refunded)' : ''}. ${chapaPayment ? 'Finance will then send it back through Chapa.' : 'Finance will then transfer it by hand.'}`}
        fields={[{ name: 'approvedAmount', label: 'Approved amount (ETB)', type: 'number', required: true, defaultValue: r.recommendedAmount ?? r.requestedAmount }, { name: 'note', label: 'Approval note', type: 'textarea', required: true }]}
        submitLabel="Approve" onSubmit={async (v) => { await adminService.refundAction(id, 'approve', v); void reload(); }} />
      <ActionDialog open={dialog === 'reject'} onClose={() => setDialog(null)} title="Reject refund" fields={[{ name: 'reason', label: 'Reason (shown to the customer)', type: 'textarea', required: true }]} submitLabel="Reject" variant="danger" onSubmit={async (v) => { await adminService.refundAction(id, 'reject', v); void reload(); }} />
      <ActionDialog open={dialog === 'transfer'} onClose={() => setDialog(null)} title="Record the Telebirr transfer" description="Send the money in Telebirr first. Recording it does not complete the refund — a colleague must verify it."
        fields={[
          { name: 'transferReference', label: 'Telebirr transaction number of your transfer', type: 'text', required: true, mono: true },
          { name: 'destinationPhone', label: 'Phone you sent it to', type: 'text', required: true, defaultValue: r.destinationPhone },
          { name: 'transferredAt', label: 'When you sent it', type: 'datetime-local', required: true },
          { name: 'note', label: 'Note (required if the phone differs)', type: 'textarea' },
        ]} submitLabel="Record transfer" onSubmit={async (v) => { await adminService.refundAction(id, 'record-transfer', v); void reload(); }} />
      <ActionDialog open={dialog === 'complete'} onClose={() => setDialog(null)} title="Verify and complete" description={`Check Mella’s Telebirr statement for outgoing transfer ${r.transferReference} to ${r.destinationPhone}.`}
        fields={[{ name: 'transferConfirmed', label: 'I saw this transfer leave Mella’s Telebirr account', type: 'checkbox', required: true }, { name: 'note', label: 'Note', type: 'textarea', required: true }]}
        submitLabel="Mark completed" onSubmit={async (v) => { await adminService.refundAction(id, 'complete', v); void reload(); }} />
    </Gate>
  );
}

