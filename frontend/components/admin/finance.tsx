'use client';

import { AlertTriangle, ArrowLeft, CheckCircle2, Flag, Receipt, RotateCcw, Search, ShieldCheck, UserPlus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Pagination } from '@/components/dashboard/pagination';
import { Button } from '@/components/ui/button';
import { FilterSelect, Tabs } from '@/components/ui/form-controls';
import { Card, EmptyState, ErrorState, Skeleton } from '@/components/ui/primitives';
import { Detail, StatusBadge, Timeline, useEnumLabel, useStatusLabel } from '@/components/ui/status';
import { useDateFormat } from '@/hooks/use-date-format';
import { useAdmin } from '@/hooks/use-admin';
import { useFetch } from '@/hooks/use-fetch';
import { etb, humanize } from '@/lib/format';
import { cn } from '@/lib/utils';
import { adminService } from '@/services/admin';
import type { AdminPayment, Refund, TimelineEvent } from '@/types/admin';
import { ActionDialog, AdminHeader, DataTable, Gate, SearchBox, SectionCard, Toolbar, useAction } from './ui';

const eventTone = (t: string) => (/APPROVED|COMPLETED/.test(t) ? 'good' : /REJECTED|REOPENED/.test(t) ? 'bad' : 'neutral') as 'good' | 'bad' | 'neutral';
/** Payment and refund history, with event names in the reader's language. */
function useTimeline() {
  const t = useTranslations('admin.finance');
  return (events: TimelineEvent[] = []) => events.map((e) => ({
    id: e.id, note: e.note, when: e.createdAt, tone: eventTone(e.type), who: e.actor?.fullName ?? t('customer'),
    title: t.has(`events.${e.type}` as never) ? t(`events.${e.type}` as never) : humanize(e.type),
  }));
}

// ------------------------------------------------------------------ registrations (eligibility)

export function RegistrationQueue() {
  const t = useTranslations('admin.registrations');
  const tc = useTranslations('admin.common');
  const fmt = useDateFormat();
  const { can } = useAdmin();
  const [status, setStatus] = useState('APPROVED');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [deciding, setDeciding] = useState<{ id: string; approve: boolean; name: string; revoke?: boolean } | null>(null);
  const { data, error, loading, reload } = useFetch(() => adminService.registrations({ status, q, page, limit: 20 }), [status, q, page]);
  return (
    <Gate any={['registrations.read']}>
      <AdminHeader eyebrow={t('eyebrow')} title={t('title')} description={t('description')} />
      <Card>
        <Toolbar>
          <Tabs label={t('statusLabel')} value={status} onChange={(v) => { setStatus(v); setPage(1); }} tabs={[
            { value: 'APPROVED', label: t('approvedBidders') }, { value: 'PAYMENT_VERIFIED', label: t('needsReview') }, { value: 'PENDING_PAYMENT', label: t('awaitingPayment') }, { value: 'REJECTED', label: t('rejectedRevoked') }, { value: '', label: tc('all') },
          ]} />
          <SearchBox placeholder={t('search')} onSearch={(v) => { setQ(v); setPage(1); }} />
        </Toolbar>
        <DataTable rows={data?.items} loading={loading} error={error} onRetry={reload}
          empty={<EmptyState icon={<ShieldCheck className="size-7" aria-hidden />} title={t('empty')}>{status === 'PAYMENT_VERIFIED' ? t('emptyReview') : t('emptyBody')}</EmptyState>}
          columns={[
            { key: 'who', header: t('customer'), cell: (r: any) => <span><Link href={`/admin/customers/${r.user.id}`} className="font-bold hover:underline" onClick={(e) => e.stopPropagation()}>{r.user.fullName}</Link><span className="block text-xs text-ink-muted">{r.user.phone} · {t('joined', { date: fmt.date(r.user.createdAt) })}</span></span> },
            { key: 'auction', header: t('auction'), cell: (r: any) => <span><span className="block font-semibold">{r.auction.title}</span><span className="text-xs text-ink-muted">{t('bidderFee', { number: r.bidderNumber, fee: etb(r.auction.registrationFee) })}</span></span> },
            { key: 'pay', header: t('feePayment'), hideOnMobile: true, cell: (r: any) => r.payments[0] ? <span className="text-xs"><StatusBadge status={r.payments[0].status} context="payment" /><span className="mt-1 block font-mono">{r.payments[0].reference}</span>{r.payments[0].decidedBy && <span className="block text-ink-muted">{t('by', { name: r.payments[0].decidedBy.fullName })}</span>}</span> : '—' },
            { key: 'status', header: t('status'), cell: (r: any) => <StatusBadge status={r.status} /> },
            { key: 'actions', header: '', cell: (r: any) => r.status === 'PAYMENT_VERIFIED' && can('registrations.approve') ? (
              <div className="flex justify-end gap-2">
                <Button size="sm" onClick={() => setDeciding({ id: r.id, approve: true, name: r.user.fullName })}>{t('approve')}</Button>
                <Button size="sm" variant="dangerOutline" onClick={() => setDeciding({ id: r.id, approve: false, name: r.user.fullName })}>{t('reject')}</Button>
              </div>)
              : r.status === 'APPROVED' && can('registrations.approve') && !['COMPLETED', 'CANCELLED'].includes(r.auction.status)
                ? <div className="flex items-center justify-end gap-3"><span className="text-xs text-ink-muted">{r.eligibilityDecidedBy ? t('by', { name: r.eligibilityDecidedBy.fullName }) : t('automatic')}</span><Button size="sm" variant="dangerOutline" onClick={() => setDeciding({ id: r.id, approve: false, name: r.user.fullName, revoke: true })}>{t('revoke')}</Button></div>
                : r.eligibilityDecidedBy ? <span className="text-xs text-ink-muted">{t('by', { name: r.eligibilityDecidedBy.fullName })}</span> : r.status === 'APPROVED' ? <span className="text-xs text-ink-muted">{t('automatic')}</span> : null },
          ]} />
        {data && <Pagination page={page} limit={20} total={data.total} onPage={setPage} />}
      </Card>
      <ActionDialog open={!!deciding} onClose={() => setDeciding(null)}
        title={deciding?.approve ? t('approveTitle', { name: deciding.name }) : deciding?.revoke ? t('revokeTitle', { name: deciding.name }) : t('rejectTitle', { name: deciding?.name ?? '' })}
        description={deciding?.approve ? t('approveDescription') : `${deciding?.revoke ? `${t('revokeDescription')} ` : ''}${t('rejectDescription')}`}
        fields={[{ name: 'note', label: deciding?.approve ? t('note') : t('reasonShown'), type: 'textarea', required: !deciding?.approve }]}
        submitLabel={deciding?.approve ? t('approveSubmit') : deciding?.revoke ? t('revokeSubmit') : t('rejectSubmit')} variant={deciding?.approve ? 'primary' : 'danger'}
        onSubmit={async (v) => { await adminService.decideRegistration(deciding!.id, deciding!.approve, v.note); void reload(); }} />
    </Gate>
  );
}

// ------------------------------------------------------------------ payments queue

export function PaymentQueue() {
  const t = useTranslations('admin.payments');
  const tc = useTranslations('admin.common');
  const enumLabel = useEnumLabel();
  const fmt = useDateFormat();
  const params = useSearchParams();
  const [status, setStatus] = useState('OPEN');
  const [assigned, setAssigned] = useState(params.get('assigned') ?? 'any');
  const [category, setCategory] = useState('');
  const [flagged, setFlagged] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const apiStatus = status === 'OPEN' ? '' : status;
  const { data, error, loading, reload } = useFetch(() => adminService.payments({ status: apiStatus, assigned, category, flagged, q, page, limit: 25 }), [apiStatus, assigned, category, flagged, q, page]);
  const rows = status === 'OPEN' ? data?.items.filter((p) => ['PENDING_VERIFICATION', 'UNDER_REVIEW', 'INFO_REQUIRED'].includes(p.status)) : data?.items;

  return (
    <Gate any={['payments.read']}>
      <AdminHeader eyebrow={t('eyebrow')} title={t('title')} description={t('description')} />
      <Card>
        <Toolbar>
          <Tabs label={t('statusLabel')} value={status} onChange={(v) => { setStatus(v); setPage(1); }} tabs={[
            { value: 'OPEN', label: t('open') }, { value: 'PENDING_VERIFICATION', label: t('pending') }, { value: 'UNDER_REVIEW', label: t('underReview') }, { value: 'INFO_REQUIRED', label: t('infoRequired') }, { value: 'APPROVED', label: t('verified') }, { value: 'REJECTED', label: t('rejected') },
          ]} />
        </Toolbar>
        <Toolbar>
          <SearchBox placeholder={t('search')} onSearch={(v) => { setQ(v); setPage(1); }} />
          <FilterSelect label={t('assignment')} value={assigned} onChange={(v) => { setAssigned(v); setPage(1); }} options={[{ value: 'any', label: t('anyone') }, { value: 'me', label: t('assignedToMe') }, { value: 'unassigned', label: tc('unassigned') }]} />
          <FilterSelect label={t('category')} value={category} onChange={(v) => { setCategory(v); setPage(1); }} options={[{ value: '', label: t('allCategories') }, { value: 'REGISTRATION_FEE', label: t('registrationFees') }, { value: 'AUCTION_PAYMENT', label: t('auctionPayments') }]} />
          <FilterSelect label={t('risk')} value={flagged} onChange={(v) => { setFlagged(v); setPage(1); }} options={[{ value: '', label: t('anyRisk') }, { value: 'true', label: t('flaggedOnly') }]} />
        </Toolbar>
        <DataTable rows={rows} loading={loading} error={error} onRetry={reload} rowHref={(p) => `/admin/payments/${p.id}`}
          empty={<EmptyState icon={<Receipt className="size-7" aria-hidden />} title={t('empty')}>{t('emptyBody')}</EmptyState>}
          columns={[
            { key: 'ref', header: t('reference'), cell: (p) => <span><span className="font-mono font-bold">{p.reference}</span>{!!p.riskFlags?.length && <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-coral-50 px-2 text-xs font-bold text-coral-700"><Flag className="size-3" aria-hidden />{p.riskFlags.length}</span>}<span className="block text-xs text-ink-muted">{enumLabel('paymentCategory', p.category)}</span></span> },
            { key: 'who', header: t('customer'), cell: (p) => <span><b>{p.user.fullName}</b><span className="block text-xs text-ink-muted">{t('from', { phone: p.senderPhone })}</span></span> },
            { key: 'amount', header: t('amount'), cell: (p) => <span className="tabular"><b>{etb(p.submittedAmount)}</b>{p.submittedAmount !== p.expectedAmount && <span className="block text-xs text-coral-700">{t('due', { amount: etb(p.expectedAmount) })}</span>}</span> },
            { key: 'when', header: t('submitted'), hideOnMobile: true, cell: (p) => <span className="text-xs">{fmt.timeAgo(p.submittedAt)}</span> },
            { key: 'assignee', header: t('verifier'), hideOnMobile: true, cell: (p) => <span className="text-xs">{p.assignedTo?.fullName ?? <span className="text-ink-muted">{tc('unassigned')}</span>}</span> },
            { key: 'status', header: t('status'), cell: (p) => <StatusBadge status={p.status} context="payment" /> },
          ]} />
        {data && <Pagination page={page} limit={25} total={data.total} onPage={setPage} />}
      </Card>
    </Gate>
  );
}

// ------------------------------------------------------------------ payment detail

function ReferenceCheck() {
  const t = useTranslations('admin.payments');
  const statusLabel = useStatusLabel();
  const [ref, setRef] = useState('');
  const [result, setResult] = useState<Awaited<ReturnType<typeof adminService.checkReference>> | null>(null);
  return (
    <SectionCard title={t('lookupTitle')} description={t('lookupDescription')}>
      <form className="flex gap-2 p-5" onSubmit={async (e) => { e.preventDefault(); if (ref.trim().length >= 4) setResult(await adminService.checkReference(ref.trim()).catch(() => null)); }}>
        <label htmlFor="ref-check" className="sr-only">{t('reference')}</label>
        <input id="ref-check" value={ref} onChange={(e) => setRef(e.target.value)} placeholder="CHK…" className="h-10 flex-1 rounded-lg border border-line-strong px-3 font-mono text-sm uppercase" />
        <Button type="submit" variant="secondary" leadingIcon={<Search className="size-4" aria-hidden />}>{t('check')}</Button>
      </form>
      {result && (
        <p className="border-t border-line px-5 py-3 text-sm">
          <span className="font-mono font-bold">{result.reference}</span>{' '}
          {result.payment ? t.rich('usedBy', { name: result.payment.user.fullName, status: statusLabel(result.payment.status, 'payment'), b: (c) => <b>{c}</b> }) : result.refund ? t('isRefund') : t('notUsed')}
          {!result.plausible && <span className="block text-coral-700">{t('unusual')}</span>}
        </p>
      )}
    </SectionCard>
  );
}

export function PaymentDetail({ id }: { id: string }) {
  const t = useTranslations('admin.payments');
  const tc = useTranslations('admin.common');
  const enumLabel = useEnumLabel();
  const fmt = useDateFormat();
  const toTimeline = useTimeline();
  const { can, me } = useAdmin();
  const { data: p, error, loading, reload } = useFetch(() => adminService.payment(id), [id]);
  const [dialog, setDialog] = useState<null | 'approve' | 'reject' | 'info' | 'assign' | 'reopen'>(null);
  const staff = useFetch(() => (can('payments.assign') ? adminService.assignable('payments.verify') : Promise.resolve([])));
  const { busy, run } = useAction();
  if (loading && !p) return <Skeleton className="h-96" />;
  if (error || !p) return <ErrorState message={error ?? t('notFound')} onRetry={reload} />;

  const mine = p.assignedTo?.id === me?.user.id;
  const canVerify = can('payments.verify') && p.userId !== me?.user.id;
  const underpaid = Number(p.submittedAmount) < Number(p.expectedAmount);

  return (
    <Gate any={['payments.read']}>
      <Link href="/admin/payments" className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-blue-700 hover:underline"><ArrowLeft className="size-4" aria-hidden />{t('back')}</Link>
      <AdminHeader eyebrow={enumLabel('paymentCategory', p.category)} title={p.reference} description={`${p.user.fullName} · ${p.auction?.title ?? ''}`}
        action={<>
          {canVerify && ['PENDING_VERIFICATION', 'UNDER_REVIEW'].includes(p.status) && !p.assignedTo && <Button onClick={() => run('claim', () => adminService.paymentAction(id, 'claim'), t('assignedToYou'), reload)} loading={busy === 'claim'}>{t('startVerification')}</Button>}
          {can('payments.assign') && ['PENDING_VERIFICATION', 'UNDER_REVIEW'].includes(p.status) && <Button variant="secondary" onClick={() => setDialog('assign')} leadingIcon={<UserPlus className="size-4" aria-hidden />}>{t('assign')}</Button>}
          {p.status === 'UNDER_REVIEW' && (mine || can('payments.assign')) && <Button variant="ghost" onClick={() => run('release', () => adminService.paymentAction(id, 'release'), t('released'), reload)}>{t('release')}</Button>}
          {can('payments.reopen') && ['APPROVED', 'REJECTED'].includes(p.status) && <Button variant="secondary" onClick={() => setDialog('reopen')}>{t('requestReopen')}</Button>}
        </>} />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="space-y-6">
          <SectionCard title={t('submittedBy')} action={<StatusBadge status={p.status} context="payment" />}>
            <dl className="grid grid-cols-2 gap-5 p-5 md:grid-cols-3">
              <Detail label={t('telebirrReference')} mono>{p.reference}</Detail>
              <Detail label={t('senderPhone')} mono>{p.senderPhone}</Detail>
              <Detail label={t('transferDate')}>{fmt.dateTime(p.transactionDate)}</Detail>
              <Detail label={t('amountSubmitted')}><span className={underpaid ? 'text-coral-700' : ''}>{etb(p.submittedAmount)}</span></Detail>
              <Detail label={t('amountDue')}>{etb(p.expectedAmount)}</Detail>
              <Detail label={t('submitted')}>{fmt.dateTime(p.submittedAt)}{p.resubmissions ? ` · ${t('resubmitted', { count: p.resubmissions })}` : ''}</Detail>
              <Detail label={t('customerAccount')}>{p.user.phone}<span className="block text-xs font-normal text-ink-muted">{p.user.email}</span></Detail>
              <Detail label={t('registration')}>{p.registration ? <>{t('bidderNumber', { number: p.registration.bidderNumber })} · <StatusBadge status={p.registration.status} /></> : '—'}</Detail>
              <Detail label={t('verifier')}>{p.assignedTo?.fullName ?? tc('unassigned')}</Detail>
            </dl>
            {p.customerNote && <p className="mx-5 mb-5 rounded-lg bg-paper px-3 py-2 text-sm"><b>{t('customerNote')}</b> {p.customerNote}</p>}
            {p.infoRequest && p.status === 'INFO_REQUIRED' && <p className="mx-5 mb-5 rounded-lg bg-coral-50 px-3 py-2 text-sm text-coral-700"><b>{t('waitingCustomer')}</b> {p.infoRequest}</p>}
          </SectionCard>

          {!!p.riskDetails?.length && (
            <SectionCard title={t('riskTitle')} description={t('riskDescription')}>
              <ul className="divide-y divide-line">{p.riskDetails.map((r) => <li key={r.flag} className="flex items-start gap-3 px-5 py-3 text-sm"><AlertTriangle className="mt-0.5 size-4 shrink-0 text-coral-500" aria-hidden />{r.description}</li>)}</ul>
            </SectionCard>
          )}

          {p.status === 'UNDER_REVIEW' && mine && (
            <SectionCard title={t('decisionTitle')} description={t('decisionDescription')}>
              <div className="flex flex-wrap gap-2 p-5">
                {can('payments.approve') && <Button onClick={() => setDialog('approve')} disabled={underpaid} leadingIcon={<CheckCircle2 className="size-4" aria-hidden />}>{t('verify')}</Button>}
                <Button variant="secondary" onClick={() => setDialog('info')}>{t('requestInfo')}</Button>
                {can('payments.reject') && <Button variant="dangerOutline" onClick={() => setDialog('reject')}>{t('reject')}</Button>}
                {underpaid && <p className="w-full text-sm text-coral-700">{t('underpaid')}</p>}
                {(!can('payments.approve') || !can('payments.reject')) && <p className="w-full text-sm text-ink-muted">{t(!can('payments.approve') && !can('payments.reject') ? 'missingBoth' : !can('payments.approve') ? 'missingApprove' : 'missingReject')}</p>}
              </div>
            </SectionCard>
          )}

          <SectionCard title={t('historyTitle')} description={t('historyDescription')}>
            <div className="p-5"><Timeline items={toTimeline(p.events)} /></div>
          </SectionCard>
        </div>
        <div className="space-y-6">
          <ReferenceCheck />
          <SectionCard title={t('sameSender')} description={t('sameSenderDescription')}>
            {p.sameSender?.length ? (
              <ul className="divide-y divide-line text-sm">{p.sameSender.map((x) => (
                <li key={x.id}><Link href={`/admin/payments/${x.id}`} className="flex justify-between gap-2 px-5 py-2.5 hover:bg-paper"><span><span className="font-mono">{x.reference}</span><span className="block text-xs text-ink-muted">{x.user.fullName}</span></span><StatusBadge status={x.status} context="payment" /></Link></li>
              ))}</ul>
            ) : <p className="px-5 py-4 text-sm text-ink-muted">{t('none')}</p>}
          </SectionCard>
          {!!p.refunds?.length && (
            <SectionCard title={t('refunds')}>
              <ul className="divide-y divide-line text-sm">{p.refunds.map((r) => <li key={r.id}><Link href={`/admin/refunds/${r.id}`} className="flex justify-between px-5 py-2.5 hover:bg-paper"><span>{etb(r.approvedAmount ?? r.requestedAmount)}</span><StatusBadge status={r.status} context="refund" /></Link></li>)}</ul>
            </SectionCard>
          )}
        </div>
      </div>

      <ActionDialog open={dialog === 'approve'} onClose={() => setDialog(null)} title={t('verifyTitle')} description={t('verifyDescription')}
        fields={[
          { name: 'referenceConfirmed', label: t('confirmReference', { reference: p.reference }), type: 'checkbox', required: true },
          { name: 'amountConfirmed', label: t('confirmAmount', { amount: etb(p.submittedAmount) }), type: 'checkbox', required: true },
          { name: 'senderConfirmed', label: t('confirmSender', { phone: p.senderPhone }), type: 'checkbox', required: true },
          { name: 'note', label: t('verificationNote'), type: 'textarea', required: true },
        ]} submitLabel={t('verify')} onSubmit={async (v) => { await adminService.paymentAction(id, 'approve', v); void reload(); }} />
      <ActionDialog open={dialog === 'reject'} onClose={() => setDialog(null)} title={t('rejectTitle')} description={t('rejectDescription')}
        fields={[{ name: 'note', label: t('reasonShown'), type: 'textarea', required: true }]} submitLabel={t('rejectSubmit')} variant="danger"
        onSubmit={async (v) => { await adminService.paymentAction(id, 'reject', v); void reload(); }} />
      <ActionDialog open={dialog === 'info'} onClose={() => setDialog(null)} title={t('infoTitle')} description={t('infoDescription')}
        fields={[{ name: 'note', label: t('yourQuestion'), type: 'textarea', required: true }]} submitLabel={t('sendRequest')}
        onSubmit={async (v) => { await adminService.paymentAction(id, 'request-info', v); void reload(); }} />
      <ActionDialog open={dialog === 'assign'} onClose={() => setDialog(null)} title={t('assignTitle')}
        fields={[{ name: 'userId', label: t('financeOfficer'), type: 'select', required: true, options: (staff.data ?? []).filter((s) => s.id !== p.userId).map((s) => ({ value: s.id, label: s.fullName })) }]} submitLabel={t('assign')}
        onSubmit={async (v) => { await adminService.paymentAction(id, 'assign', v); void reload(); }} />
      <ActionDialog open={dialog === 'reopen'} onClose={() => setDialog(null)} title={t('reopenTitle')} description={t('reopenDescription')}
        fields={[{ name: 'reason', label: t('reopenReason'), type: 'textarea', required: true }]} submitLabel={t('sendForApproval')}
        onSubmit={async (v) => { await adminService.paymentAction(id, 'reopen-request', v); void reload(); }} />
    </Gate>
  );
}

// ------------------------------------------------------------------ refunds

/** Steps of a refund; labels are admin.refunds.flow.<key>. */
const REFUND_FLOW = [{ key: 'REQUESTED' }, { key: 'UNDER_REVIEW' }, { key: 'APPROVED' }, { key: 'PROCESSING' }, { key: 'COMPLETED' }] as const;

export function RefundQueue() {
  const t = useTranslations('admin.refunds');
  const tc = useTranslations('admin.common');
  const statusLabel = useStatusLabel();
  const fmt = useDateFormat();
  const [status, setStatus] = useState('');
  const [mine, setMine] = useState('any');
  const [page, setPage] = useState(1);
  const { data, error, loading, reload } = useFetch(() => adminService.refunds({ status, mine, page, limit: 25 }), [status, mine, page]);
  return (
    <Gate any={['refunds.read']}>
      <AdminHeader eyebrow={t('eyebrow')} title={t('title')} description={t('description')} />
      <Card>
        <Toolbar>
          <Tabs label={t('statusLabel')} value={status} onChange={(v) => { setStatus(v); setPage(1); }} tabs={[{ value: '', label: tc('all') }, ...REFUND_FLOW.map((s) => ({ value: s.key, label: statusLabel(s.key, 'refund') })), { value: 'REJECTED', label: t('rejected') }]} />
          <FilterSelect label={t('mine')} value={mine} onChange={setMine} options={[{ value: 'any', label: t('everything') }, { value: 'me', label: t('workedOn') }]} />
        </Toolbar>
        <DataTable rows={data?.items} loading={loading} error={error} onRetry={reload} rowHref={(r) => `/admin/refunds/${r.id}`}
          empty={<EmptyState icon={<RotateCcw className="size-7" aria-hidden />} title={t('empty')} />}
          columns={[
            { key: 'who', header: t('customer'), cell: (r: Refund) => <span><b>{r.user?.fullName}</b><span className="block text-xs text-ink-muted">{t('to', { phone: r.destinationPhone })}</span></span> },
            { key: 'amount', header: t('amount'), cell: (r: Refund) => <b className="tabular">{etb(r.approvedAmount ?? r.requestedAmount)}</b> },
            { key: 'origin', header: t('reason'), hideOnMobile: true, cell: (r: Refund) => <span className="line-clamp-2 text-xs text-ink-soft">{r.origin === 'AUCTION_CANCELLED' ? t('auctionCancelled') : r.reason}</span> },
            { key: 'when', header: t('opened'), hideOnMobile: true, cell: (r: Refund) => <span className="text-xs">{fmt.timeAgo(r.createdAt)}</span> },
            { key: 'status', header: t('step'), cell: (r: Refund) => <StatusBadge status={r.status} context="refund" /> },
          ]} />
        {data && <Pagination page={page} limit={25} total={data.total} onPage={setPage} />}
      </Card>
    </Gate>
  );
}

export function RefundDetail({ id }: { id: string }) {
  const t = useTranslations('admin.refunds');
  const fmt = useDateFormat();
  const enumLabel = useEnumLabel();
  const toTimeline = useTimeline();
  const { can, me } = useAdmin();
  const { data: r, error, loading, reload } = useFetch(() => adminService.refund(id), [id]);
  const [dialog, setDialog] = useState<null | 'review' | 'approve' | 'reject' | 'transfer' | 'complete'>(null);
  const { busy, run } = useAction();
  if (loading && !r) return <Skeleton className="h-96" />;
  if (error || !r) return <ErrorState message={error ?? t('notFound')} onRetry={reload} />;
  const uid = me?.user.id;
  const step = r.status === 'REJECTED' ? -1 : REFUND_FLOW.findIndex((s) => s.key === r.status) + (r.status === 'PROCESSING' && r.transferRecordedAt ? 0 : 0);
  const iWorked = (x?: { id: string } | null) => !!x && x.id === uid;

  // What this person can do next — mirrors the server's separation-of-duties rules.
  const next = (() => {
    if (r.user?.id === uid) return null;
    if (r.status === 'REQUESTED' && can('refunds.review') && !(r.origin === 'STAFF' && iWorked(r.requestedBy))) return 'start-review';
    if (r.status === 'UNDER_REVIEW' && !r.reviewedAt && iWorked(r.reviewer)) return 'review';
    if (r.status === 'UNDER_REVIEW' && r.reviewedAt && can('refunds.approve') && !iWorked(r.reviewer) && !iWorked(r.requestedBy)) return 'decide';
    if (r.status === 'APPROVED' && can('refunds.process') && !iWorked(r.approver) && !iWorked(r.requestedBy)) return 'start-processing';
    if (r.status === 'PROCESSING' && !r.transferRecordedAt && iWorked(r.processor)) return 'transfer';
    if (r.status === 'PROCESSING' && r.transferRecordedAt && can('refunds.verify_transfer') && !iWorked(r.processor)) return 'complete';
    return null;
  })();

  return (
    <Gate any={['refunds.read']}>
      <Link href="/admin/refunds" className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-blue-700 hover:underline"><ArrowLeft className="size-4" aria-hidden />{t('title')}</Link>
      <AdminHeader eyebrow={t('refund')} title={t('heading', { amount: etb(r.approvedAmount ?? r.requestedAmount), name: r.user?.fullName ?? '' })} description={r.reason} />

      <Card className="mb-6 p-5">
        {r.status === 'REJECTED' ? <p className="font-semibold text-coral-700">{t('rejectedBy', { name: r.approver?.fullName ?? '', reason: r.rejectionReason ?? '' })}</p> : (
          <ol className="grid gap-3 sm:grid-cols-5">
            {REFUND_FLOW.map((s, i) => {
              const done = i < step || r.status === 'COMPLETED' || (s.key === 'UNDER_REVIEW' && !!r.reviewedAt) || (s.key === 'PROCESSING' && !!r.transferRecordedAt);
              const who = [r.requestedBy, r.reviewer, r.approver, r.processor, r.completedBy][i];
              return (
                <li key={s.key} className={cn('rounded-xl border p-3', done ? 'border-leaf-500/40 bg-leaf-50' : i === step ? 'border-blue-300 bg-blue-50' : 'border-line')}>
                  <p className="text-xs font-bold uppercase tracking-wide text-ink-muted">{t('stepN', { n: i + 1 })}</p>
                  <p className="font-bold">{t(`flow.${s.key}`)}</p>
                  <p className="text-xs text-ink-soft">{who?.fullName ?? (i === 0 && r.origin === 'CUSTOMER' ? t('customer') : '—')}</p>
                </li>
              );
            })}
          </ol>
        )}
        {next && (
          <div className="mt-5 flex flex-wrap gap-2 border-t border-line pt-5">
            {next === 'start-review' && <Button onClick={() => run('sr', () => adminService.refundAction(id, 'start-review'), t('reviewing'), reload)} loading={busy === 'sr'}>{t('startReview')}</Button>}
            {next === 'review' && <Button onClick={() => setDialog('review')}>{t('submitReview')}</Button>}
            {next === 'decide' && <><Button onClick={() => setDialog('approve')}>{t('approveRefund')}</Button><Button variant="dangerOutline" onClick={() => setDialog('reject')}>{t('reject')}</Button></>}
            {next === 'start-processing' && <Button onClick={() => run('sp', () => adminService.refundAction(id, 'start-processing'), t('processing'), reload)} loading={busy === 'sp'}>{t('willTransfer')}</Button>}
            {next === 'transfer' && <Button onClick={() => setDialog('transfer')}>{t('recordTransfer')}</Button>}
            {next === 'complete' && <Button onClick={() => setDialog('complete')} leadingIcon={<CheckCircle2 className="size-4" aria-hidden />}>{t('verifyComplete')}</Button>}
          </div>
        )}
      </Card>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <SectionCard title={t('details')} action={<StatusBadge status={r.status} context="refund" />}>
          <dl className="grid grid-cols-2 gap-5 p-5 md:grid-cols-3">
            <Detail label={t('originalReference')} mono>{r.originalReference}</Detail>
            <Detail label={t('originalAmount')}>{etb(r.originalAmount)}</Detail>
            <Detail label={t('requested')}>{etb(r.requestedAmount)}</Detail>
            <Detail label={t('recommended')}>{etb(r.recommendedAmount)}</Detail>
            <Detail label={t('approved')}>{etb(r.approvedAmount)}</Detail>
            <Detail label={t('origin')}>{t.has(`origins.${r.origin}` as never) ? t(`origins.${r.origin}` as never) : humanize(r.origin)}</Detail>
            <Detail label={t('customerPhone')} mono>{r.customerPhone}</Detail>
            <Detail label={t('destinationPhone')} mono>{r.destinationPhone}</Detail>
            <Detail label={t('transferReference')} mono>{r.transferReference}</Detail>
            <Detail label={t('transferredAt')}>{r.transferredAt ? fmt.dateTime(r.transferredAt) : '—'}</Detail>
            <Detail label={t('completed')}>{r.completedAt ? fmt.dateTime(r.completedAt) : '—'}</Detail>
            <Detail label={t('payment')}>{r.payment && <Link href={`/admin/payments/${r.payment.id}`} className="text-blue-700 hover:underline">{enumLabel('paymentCategory', r.payment.category)}</Link>}</Detail>
          </dl>
          {r.reviewNote && <p className="mx-5 mb-3 rounded-lg bg-paper px-3 py-2 text-sm"><b>{t('review')}</b> {r.reviewNote}</p>}
          {r.approvalNote && <p className="mx-5 mb-5 rounded-lg bg-paper px-3 py-2 text-sm"><b>{t('approval')}</b> {r.approvalNote}</p>}
        </SectionCard>
        <SectionCard title={t('history')} description={t('historyDescription')}>
          <div className="p-5"><Timeline items={toTimeline(r.events)} /></div>
        </SectionCard>
      </div>

      <ActionDialog open={dialog === 'review'} onClose={() => setDialog(null)} title={t('reviewTitle')} description={t('reviewDescription')}
        fields={[{ name: 'recommendation', label: t('recommendation'), type: 'select', required: true, options: [{ value: 'APPROVE', label: t('approve') }, { value: 'REJECT', label: t('reject') }] }, { name: 'recommendedAmount', label: t('recommendedAmount'), type: 'number', defaultValue: r.requestedAmount }, { name: 'note', label: t('reviewNotes'), type: 'textarea', required: true }]}
        submitLabel={t('submitReview')} onSubmit={async (v) => { await adminService.refundAction(id, 'review', v); void reload(); }} />
      <ActionDialog open={dialog === 'approve'} onClose={() => setDialog(null)} title={t('approveRefund')} description={t('approveDescription', { amount: etb(r.originalAmount) })}
        fields={[{ name: 'approvedAmount', label: t('approvedAmount'), type: 'number', required: true, defaultValue: r.recommendedAmount ?? r.requestedAmount }, { name: 'note', label: t('approvalNote'), type: 'textarea', required: true }]}
        submitLabel={t('approve')} onSubmit={async (v) => { await adminService.refundAction(id, 'approve', v); void reload(); }} />
      <ActionDialog open={dialog === 'reject'} onClose={() => setDialog(null)} title={t('rejectTitle')} fields={[{ name: 'reason', label: t('reasonShown'), type: 'textarea', required: true }]} submitLabel={t('reject')} variant="danger" onSubmit={async (v) => { await adminService.refundAction(id, 'reject', v); void reload(); }} />
      <ActionDialog open={dialog === 'transfer'} onClose={() => setDialog(null)} title={t('transferTitle')} description={t('transferDescription')}
        fields={[
          { name: 'transferReference', label: t('transferRefField'), type: 'text', required: true, mono: true },
          { name: 'destinationPhone', label: t('sentTo'), type: 'text', required: true, defaultValue: r.destinationPhone },
          { name: 'transferredAt', label: t('sentWhen'), type: 'datetime-local', required: true },
          { name: 'note', label: t('transferNote'), type: 'textarea' },
        ]} submitLabel={t('recordTransferSubmit')} onSubmit={async (v) => { await adminService.refundAction(id, 'record-transfer', v); void reload(); }} />
      <ActionDialog open={dialog === 'complete'} onClose={() => setDialog(null)} title={t('completeTitle')} description={t('completeDescription', { reference: r.transferReference ?? '', phone: r.destinationPhone })}
        fields={[{ name: 'transferConfirmed', label: t('sawTransfer'), type: 'checkbox', required: true }, { name: 'note', label: t('note'), type: 'textarea', required: true }]}
        submitLabel={t('markCompleted')} onSubmit={async (v) => { await adminService.refundAction(id, 'complete', v); void reload(); }} />
    </Gate>
  );
}

