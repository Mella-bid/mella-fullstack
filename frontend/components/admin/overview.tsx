'use client';

import { AlertTriangle, CheckSquare, ClipboardCheck, Gavel, Receipt, RotateCcw, ShieldCheck, Users } from 'lucide-react';
import Link from 'next/link';
import { ErrorState, Skeleton } from '@/components/ui/primitives';
import { StatTile } from '@/components/ui/status';
import { useAdmin } from '@/hooks/use-admin';
import { useFetch } from '@/hooks/use-fetch';
import { CATEGORY_LABEL, etb, LEVEL_LABEL, relative } from '@/lib/format';
import { firstName } from '@/lib/utils';
import { adminService } from '@/services/admin';
import type { FinanceSummary } from '@/types/admin';
import { AdminHeader, SectionCard } from './ui';

/** Six-month bar chart of verified money in, stacked by payment category. */
export function MonthlyBars({ data }: { data: FinanceSummary['monthly'] }) {
  const months = [...new Set(data.map((d) => d.month.slice(0, 7)))].sort();
  if (!months.length) return <p className="px-5 py-8 text-center text-sm text-ink-muted">No verified payments in the last six months.</p>;
  const totals = months.map((m) => data.filter((d) => d.month.startsWith(m)).reduce((s, d) => s + d.total, 0));
  const max = Math.max(...totals, 1);
  return (
    <div className="px-5 pb-5 pt-4">
      <div className="flex h-44 items-end gap-3" role="img" aria-label={`Verified payments by month: ${months.map((m, i) => `${m} ${etb(totals[i])}`).join(', ')}`}>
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
      <div className="mt-3 flex gap-4 text-xs text-ink-soft"><span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-blue-600" />Registration fees</span><span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-marigold-400" />Auction payments</span></div>
    </div>
  );
}

export function AdminOverview() {
  const { me } = useAdmin();
  const { data: d, error, loading, reload } = useFetch(() => adminService.dashboard());
  if (loading && !d) return <div className="space-y-4"><Skeleton className="h-24" /><div className="grid gap-4 md:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-28" />)}</div></div>;
  if (error || !d) return <ErrorState message={error ?? 'Unavailable'} onRetry={reload} />;

  return (
    <div className="space-y-6">
      <AdminHeader eyebrow={me ? LEVEL_LABEL[me.level] : undefined} title={`Good to see you, ${firstName(me?.user.fullName ?? '')}`} description="Everything below is limited to the areas you are allowed to work in." />

      <div className="grid gap-3 sm:grid-cols-3">
        <Link href="/admin/tasks" className="flex items-center gap-3 rounded-xl border border-line bg-white px-4 py-3 hover:border-blue-300"><CheckSquare className="size-5 text-blue-600" aria-hidden /><span className="text-sm"><b className="tabular">{d.myWork.openTasks}</b> open tasks{d.myWork.overdueTasks ? <span className="text-coral-700"> · {d.myWork.overdueTasks} overdue</span> : ''}</span></Link>
        <Link href="/admin/approvals" className="flex items-center gap-3 rounded-xl border border-line bg-white px-4 py-3 hover:border-blue-300"><ClipboardCheck className="size-5 text-blue-600" aria-hidden /><span className="text-sm"><b className="tabular">{d.myWork.approvalsWaiting}</b> approvals waiting for you</span></Link>
        {d.payments && <Link href="/admin/payments?assigned=me" className="flex items-center gap-3 rounded-xl border border-line bg-white px-4 py-3 hover:border-blue-300"><Receipt className="size-5 text-blue-600" aria-hidden /><span className="text-sm"><b className="tabular">{d.payments.assignedToMe}</b> payments assigned to you</span></Link>}
      </div>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {d.customers && <StatTile label="Registered customers" value={d.customers.total} hint={`${d.customers.verified} verified · ${d.customers.newThisWeek} new this week`} icon={<Users className="size-4" aria-hidden />} href="/admin/customers" />}
        {d.registrations && <StatTile label="Pending registrations" value={d.registrations.pending} hint={`${d.registrations.awaitingEligibility} need eligibility review`} tone={d.registrations.awaitingEligibility ? 'alert' : 'neutral'} icon={<ShieldCheck className="size-4" aria-hidden />} href="/admin/registrations" />}
        {d.payments && <StatTile label="Telebirr verifications" value={d.payments.pending} hint={`${d.payments.flagged} flagged · ${d.payments.infoRequired} awaiting customer`} tone={d.payments.pending ? 'alert' : 'good'} icon={<Receipt className="size-4" aria-hidden />} href="/admin/payments" />}
        {d.auctions && <StatTile label="Active auctions" value={d.auctions.active} hint={`${d.auctions.upcoming} upcoming · ${d.auctions.drafts} drafts`} icon={<Gavel className="size-4" aria-hidden />} href="/admin/auctions" />}
        {d.auctions && <StatTile label="Total bids" value={d.auctions.totalBids} hint={`${d.auctions.winningBidders} winning bidders`} icon={<Gavel className="size-4" aria-hidden />} />}
        {d.refunds && <StatTile label="Pending refunds" value={d.refunds.pending} hint={d.refunds.awaitingMe ? `${d.refunds.awaitingMe} waiting on you` : 'Across all steps'} tone={d.refunds.pending ? 'alert' : 'good'} icon={<RotateCcw className="size-4" aria-hidden />} href="/admin/refunds" />}
        {d.refunds && <StatTile label="Completed refunds" value={d.refunds.completed} hint={`${etb(d.refunds.completedAmount)} returned`} tone="good" icon={<RotateCcw className="size-4" aria-hidden />} />}
        {d.disputes && <StatTile label="Open disputes" value={d.disputes.open} tone={d.disputes.open ? 'alert' : 'good'} icon={<AlertTriangle className="size-4" aria-hidden />} href="/admin/disputes" />}
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.25fr_1fr]">
        {d.finance && (
          <SectionCard title="Financial summary" description="Verified payments (Telebirr and Chapa) minus completed refunds." action={<Link href="/admin/reports" className="text-sm font-semibold text-blue-700 hover:underline">Reports</Link>}>
            <dl className="grid grid-cols-3 gap-4 border-b border-line px-5 py-4">
              <div><dt className="text-xs text-ink-muted">Received</dt><dd className="font-display text-xl font-extrabold tabular">{etb(d.finance.received)}</dd></div>
              <div><dt className="text-xs text-ink-muted">Refunded</dt><dd className="font-display text-xl font-extrabold tabular text-coral-700">{etb(d.finance.refunded)}</dd></div>
              <div><dt className="text-xs text-ink-muted">Net</dt><dd className="font-display text-xl font-extrabold tabular text-leaf-700">{etb(d.finance.net)}</dd></div>
            </dl>
            <MonthlyBars data={d.finance.monthly} />
            <ul className="divide-y divide-line border-t border-line text-sm">
              {d.finance.byCategory.map((c) => <li key={c.category} className="flex justify-between px-5 py-2.5"><span>{CATEGORY_LABEL[c.category]} <span className="text-ink-muted">· {c.count}</span></span><b className="tabular">{etb(c.total)}</b></li>)}
            </ul>
          </SectionCard>
        )}
        <div className="space-y-6">
          {d.auctions && (d.auctions.missedGoal?.length ?? 0) > 0 && (
            <SectionCard title="Missed goal: cancel to refund" description="Bidding never opened before the closing time. Customers were promised their fee back: open each lot and cancel it, which refunds every verified fee.">
              <ul className="divide-y divide-line">
                {d.auctions.missedGoal?.map((a) => (
                  <li key={a.id}><Link href={`/admin/auctions/${a.id}`} className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-paper">
                    <span className="min-w-0"><span className="block truncate font-semibold">{a.title}</span><span className="text-xs text-ink-muted">Closed {relative(a.endsAt)} · {a.payments} {a.payments === 1 ? 'payment' : 'payments'} to refund</span></span>
                    <span className="shrink-0 rounded-full bg-coral-50 px-2.5 py-0.5 text-xs font-bold text-coral-700">Cancel</span>
                  </Link></li>
                ))}
              </ul>
            </SectionCard>
          )}
          {d.auctions && (
            <SectionCard title="Goal at risk" description="Opening within 48 hours with too few verified registrations.">
              {d.auctions.goalAtRisk.length === 0 ? <p className="px-5 py-6 text-sm text-ink-muted">Nothing at risk right now.</p> : (
                <ul className="divide-y divide-line">
                  {d.auctions.goalAtRisk.map((a) => (
                    <li key={a.id}><Link href={`/admin/auctions/${a.id}`} className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-paper">
                      <span className="min-w-0"><span className="block truncate font-semibold">{a.title}</span><span className="text-xs text-ink-muted">Opens {relative(a.startsAt)}</span></span>
                      <span className="shrink-0 rounded-full bg-coral-50 px-2.5 py-0.5 text-xs font-bold tabular text-coral-700">{a.confirmed}/{a.registrationGoal}</span>
                    </Link></li>
                  ))}
                </ul>
              )}
            </SectionCard>
          )}
          {d.departments && (
            <SectionCard title="Department activity" description="Audited actions in the last 7 days.">
              <ul className="divide-y divide-line text-sm">
                {d.departments.map((x) => (
                  <li key={x.id}><Link href={`/admin/departments/${x.id}`} className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-4 px-5 py-2.5 hover:bg-paper">
                    <span className="truncate font-semibold">{x.name}</span>
                    <span className="text-xs text-ink-muted tabular">{x.members} people · {x.openTasks} open tasks</span>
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
