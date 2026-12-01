'use client';

import { AlertTriangle, CheckSquare, ClipboardCheck, Gavel, Receipt, RotateCcw, ShieldCheck, Users } from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { ErrorState, Skeleton } from '@/components/ui/primitives';
import { StatTile, useEnumLabel } from '@/components/ui/status';
import { useDateFormat } from '@/hooks/use-date-format';
import { useAdmin } from '@/hooks/use-admin';
import { useFetch } from '@/hooks/use-fetch';
import { etb } from '@/lib/format';
import { firstName } from '@/lib/utils';
import { adminService } from '@/services/admin';
import type { FinanceSummary } from '@/types/admin';
import { AdminHeader, SectionCard } from './ui';

/** Six-month bar chart of verified money in, stacked by payment category. */
export function MonthlyBars({ data }: { data: FinanceSummary['monthly'] }) {
  const t = useTranslations('admin.overview');
  const months = [...new Set(data.map((d) => d.month.slice(0, 7)))].sort();
  if (!months.length) return <p className="px-5 py-8 text-center text-sm text-ink-muted">{t('noPayments')}</p>;
  const totals = months.map((m) => data.filter((d) => d.month.startsWith(m)).reduce((s, d) => s + d.total, 0));
  const max = Math.max(...totals, 1);
  return (
    <div className="px-5 pb-5 pt-4">
      <div className="flex h-44 items-end gap-3" role="img" aria-label={t('chartLabel', { values: months.map((m, i) => `${m} ${etb(totals[i])}`).join(', ') })}>
        {months.map((m, i) => {
          const reg = data.filter((d) => d.month.startsWith(m) && d.category === 'REGISTRATION_FEE').reduce((s, d) => s + d.total, 0);
          const pct = (totals[i] / max) * 100;
          return (
            <div key={m} className="flex h-full flex-1 flex-col items-center justify-end gap-1.5">
              <span className="text-[0.7rem] font-semibold tabular text-ink-soft">{new Intl.NumberFormat('en', { notation: 'compact' }).format(totals[i])}</span>
              <div className="flex w-full max-w-12 flex-col justify-end overflow-hidden rounded-t-lg" style={{ height: `${Math.max(pct, 2)}%` }}>
                <div className="bg-marigold-400" style={{ height: `${totals[i] ? ((totals[i] - reg) / totals[i]) * 100 : 0}%` }} />
                <div className="flex-1 bg-blue-600" />
              </div>
              <span className="text-[0.7rem] text-ink-muted">{new Date(`${m}-01`).toLocaleDateString('en-GB', { month: 'short' })}</span>
            </div>
          );
        })}
      </div>
      <div className="mt-3 flex gap-4 text-xs text-ink-soft"><span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-blue-600" />{t('registrationFees')}</span><span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-marigold-400" />{t('auctionPayments')}</span></div>
    </div>
  );
}

export function AdminOverview() {
  const t = useTranslations('admin.overview');
  const enumLabel = useEnumLabel();
  const fmt = useDateFormat();
  const { me } = useAdmin();
  const { data: d, error, loading, reload } = useFetch(() => adminService.dashboard());
  if (loading && !d) return <div className="space-y-4"><Skeleton className="h-24" /><div className="grid gap-4 md:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-28" />)}</div></div>;
  if (error || !d) return <ErrorState message={error ?? t('unavailable')} onRetry={reload} />;

  return (
    <div className="space-y-6">
      <AdminHeader eyebrow={me ? enumLabel('level', me.level) : undefined} title={t('greeting', { name: firstName(me?.user.fullName ?? '') })} description={t('description')} />

      <div className="grid gap-3 sm:grid-cols-3">
        <Link href="/admin/tasks" className="flex items-center gap-3 rounded-xl border border-line bg-white px-4 py-3 hover:border-blue-300"><CheckSquare className="size-5 text-blue-600" aria-hidden /><span className="text-sm">{t.rich('openTasks', { count: d.myWork.openTasks, b: (c) => <b className="tabular">{c}</b> })}{d.myWork.overdueTasks ? <span className="text-coral-700"> · {t('overdue', { count: d.myWork.overdueTasks })}</span> : ''}</span></Link>
        <Link href="/admin/approvals" className="flex items-center gap-3 rounded-xl border border-line bg-white px-4 py-3 hover:border-blue-300"><ClipboardCheck className="size-5 text-blue-600" aria-hidden /><span className="text-sm">{t.rich('approvalsWaiting', { count: d.myWork.approvalsWaiting, b: (c) => <b className="tabular">{c}</b> })}</span></Link>
        {d.payments && <Link href="/admin/payments?assigned=me" className="flex items-center gap-3 rounded-xl border border-line bg-white px-4 py-3 hover:border-blue-300"><Receipt className="size-5 text-blue-600" aria-hidden /><span className="text-sm">{t.rich('paymentsAssigned', { count: d.payments.assignedToMe, b: (c) => <b className="tabular">{c}</b> })}</span></Link>}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {d.customers && <StatTile label={t('customers')} value={d.customers.total} hint={t('customersHint', { verified: d.customers.verified, week: d.customers.newThisWeek })} icon={<Users className="size-4" aria-hidden />} href="/admin/customers" />}
        {d.registrations && <StatTile label={t('pendingRegistrations')} value={d.registrations.pending} hint={t('eligibilityHint', { count: d.registrations.awaitingEligibility })} tone={d.registrations.awaitingEligibility ? 'alert' : 'neutral'} icon={<ShieldCheck className="size-4" aria-hidden />} href="/admin/registrations" />}
        {d.payments && <StatTile label={t('verifications')} value={d.payments.pending} hint={t('verificationsHint', { flagged: d.payments.flagged, waiting: d.payments.infoRequired })} tone={d.payments.pending ? 'alert' : 'good'} icon={<Receipt className="size-4" aria-hidden />} href="/admin/payments" />}
        {d.auctions && <StatTile label={t('activeAuctions')} value={d.auctions.active} hint={t('auctionsHint', { upcoming: d.auctions.upcoming, drafts: d.auctions.drafts })} icon={<Gavel className="size-4" aria-hidden />} href="/admin/auctions" />}
        {d.auctions && <StatTile label={t('totalBids')} value={d.auctions.totalBids} hint={t('winnersHint', { count: d.auctions.winningBidders })} icon={<Gavel className="size-4" aria-hidden />} />}
        {d.refunds && <StatTile label={t('pendingRefunds')} value={d.refunds.pending} hint={d.refunds.awaitingMe ? t('waitingOnYou', { count: d.refunds.awaitingMe }) : t('allSteps')} tone={d.refunds.pending ? 'alert' : 'good'} icon={<RotateCcw className="size-4" aria-hidden />} href="/admin/refunds" />}
        {d.refunds && <StatTile label={t('completedRefunds')} value={d.refunds.completed} hint={t('returned', { amount: etb(d.refunds.completedAmount) })} tone="good" icon={<RotateCcw className="size-4" aria-hidden />} />}
        {d.disputes && <StatTile label={t('openDisputes')} value={d.disputes.open} tone={d.disputes.open ? 'alert' : 'good'} icon={<AlertTriangle className="size-4" aria-hidden />} href="/admin/disputes" />}
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.25fr_1fr]">
        {d.finance && (
          <SectionCard title={t('financeTitle')} description={t('financeDescription')} action={<Link href="/admin/reports" className="text-sm font-semibold text-blue-700 hover:underline">{t('reports')}</Link>}>
            <dl className="grid grid-cols-3 gap-4 border-b border-line px-5 py-4">
              <div><dt className="text-xs text-ink-muted">{t('received')}</dt><dd className="font-display text-xl font-extrabold tabular">{etb(d.finance.received)}</dd></div>
              <div><dt className="text-xs text-ink-muted">{t('refunded')}</dt><dd className="font-display text-xl font-extrabold tabular text-coral-700">{etb(d.finance.refunded)}</dd></div>
              <div><dt className="text-xs text-ink-muted">{t('net')}</dt><dd className="font-display text-xl font-extrabold tabular text-leaf-700">{etb(d.finance.net)}</dd></div>
            </dl>
            <MonthlyBars data={d.finance.monthly} />
            <ul className="divide-y divide-line border-t border-line text-sm">
              {d.finance.byCategory.map((c) => <li key={c.category} className="flex justify-between px-5 py-2.5"><span>{enumLabel('paymentCategory', c.category)} <span className="text-ink-muted">· {c.count}</span></span><b className="tabular">{etb(c.total)}</b></li>)}
            </ul>
          </SectionCard>
        )}
        <div className="space-y-6">
          {d.auctions && (
            <SectionCard title={t('atRisk')} description={t('atRiskDescription')}>
              {d.auctions.goalAtRisk.length === 0 ? <p className="px-5 py-6 text-sm text-ink-muted">{t('nothingAtRisk')}</p> : (
                <ul className="divide-y divide-line">
                  {d.auctions.goalAtRisk.map((a) => (
                    <li key={a.id}><Link href={`/admin/auctions/${a.id}`} className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-paper">
                      <span className="min-w-0"><span className="block truncate font-semibold">{a.title}</span><span className="text-xs text-ink-muted">{t('opens', { when: fmt.relative(a.startsAt) })}</span></span>
                      <span className="shrink-0 rounded-full bg-coral-50 px-2.5 py-0.5 text-xs font-bold tabular text-coral-700">{a.confirmed}/{a.registrationGoal}</span>
                    </Link></li>
                  ))}
                </ul>
              )}
            </SectionCard>
          )}
          {d.departments && (
            <SectionCard title={t('departmentActivity')} description={t('departmentActivityDescription')}>
              <ul className="divide-y divide-line text-sm">
                {d.departments.map((x) => (
                  <li key={x.id}><Link href={`/admin/departments/${x.id}`} className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-4 px-5 py-2.5 hover:bg-paper">
                    <span className="truncate font-semibold">{x.name}</span>
                    <span className="text-xs text-ink-muted tabular">{t('departmentHint', { people: x.members, tasks: x.openTasks })}</span>
                    <b className="w-10 text-right tabular">{x.actionsLast7Days}</b>
                  </Link></li>
                ))}
              </ul>
            </SectionCard>
          )}
        </div>
      </div>
    </div>
  );
}
