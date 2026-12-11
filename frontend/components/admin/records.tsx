'use client';

import { ChevronDown, Download, FileClock, Plus, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Pagination } from '@/components/dashboard/pagination';
import { Button, buttonStyles } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { FilterSelect } from '@/components/ui/form-controls';
import { Card, EmptyState, ErrorState, FormAlert, Skeleton } from '@/components/ui/primitives';
import { StatTile } from '@/components/ui/status';
import { useFetch } from '@/hooks/use-fetch';
import { useToast } from '@/hooks/use-toast';
import { ApiError } from '@/lib/api';
import { errorMessage } from '@/lib/forms';
import { CATEGORY_LABEL, etb, humanize } from '@/lib/format';
import { cn } from '@/lib/utils';
import { normalizePhone } from '@/lib/validation';
import { qs } from '@/services/auctions';
import { adminService } from '@/services/admin';
import { MonthlyBars } from './overview';
import { useAdmin } from '@/hooks/use-admin';
import { AdminHeader, Gate, SearchBox, SectionCard, Toolbar } from './ui';

// ------------------------------------------------------------------ audit

const ENTITIES = ['', 'Auction', 'Payment', 'Refund', 'User', 'Department', 'Role', 'Bid', 'BidDispute', 'AuctionRegistration', 'Task', 'SystemSetting', 'Session'];

function Json({ value }: { value: unknown }) {
  if (value === null || value === undefined) return <span className="text-ink-muted">—</span>;
  return <pre className="max-h-64 overflow-auto rounded-lg bg-indigo-deep p-3 text-[0.75rem] leading-relaxed text-blue-100">{JSON.stringify(value, null, 2)}</pre>;
}

export function AuditLog() {
  const [entityType, setEntityType] = useState('');
  const [action, setAction] = useState('');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<string | null>(null);
  const { data, error, loading, reload } = useFetch(() => adminService.audit({ entityType, action, page, limit: 30 }), [entityType, action, page]);
  return (
    <Gate any={['audit.read']}>
      <AdminHeader eyebrow="Security" title="Audit log" description="Who did what, to which record, and when — with before and after values. Entries are append-only: the database refuses edits and deletions." />
      <Card>
        <Toolbar>
          <SearchBox placeholder="Action, e.g. payment.approved" onSearch={(v) => { setAction(v); setPage(1); }} />
          <FilterSelect label="Record type" value={entityType} onChange={(v) => { setEntityType(v); setPage(1); }} options={ENTITIES.map((e) => ({ value: e, label: e ? humanize(e.replace(/([a-z])([A-Z])/g, '$1_$2')) : 'All records' }))} />
        </Toolbar>
        {loading && !data ? <div className="p-5"><Skeleton className="h-40" /></div> : error && !data ? <ErrorState message={error} onRetry={reload} />
          : !data?.items.length ? <EmptyState icon={<FileClock className="size-7" aria-hidden />} title="No entries match" /> : (
            <ul className="divide-y divide-line">
              {data.items.map((e) => (
                <li key={e.id}>
                  <button type="button" onClick={() => setOpen(open === e.id ? null : e.id)} aria-expanded={open === e.id} className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-5 py-3 text-left hover:bg-paper">
                    <span className="min-w-0">
                      <span className="font-mono text-[0.85rem] font-bold">{e.action}</span>
                      <span className="block truncate text-xs text-ink-muted">{e.actor?.fullName ?? 'System'} · {e.entityType}{e.entityId ? ` ${e.entityId.slice(0, 8)}…` : ''}{e.departmentKey ? ` · ${e.departmentKey}` : ''}{e.ipAddress ? ` · ${e.ipAddress}` : ''}</span>
                    </span>
                    <span className="flex items-center gap-2 text-xs text-ink-muted tabular">{new Date(e.createdAt).toLocaleString('en-GB')}<ChevronDown className={cn('size-4 transition-transform', open === e.id && 'rotate-180')} aria-hidden /></span>
                  </button>
                  {open === e.id && (
                    <div className="grid gap-3 px-5 pb-4 md:grid-cols-3">
                      <div><p className="mb-1 text-xs font-bold uppercase text-ink-muted">Before</p><Json value={e.before} /></div>
                      <div><p className="mb-1 text-xs font-bold uppercase text-ink-muted">After</p><Json value={e.after} /></div>
                      <div><p className="mb-1 text-xs font-bold uppercase text-ink-muted">Details</p><Json value={e.metadata} /></div>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        {data && <Pagination page={page} limit={30} total={data.total} onPage={setPage} />}
      </Card>
    </Gate>
  );
}

// ------------------------------------------------------------------ settings

/** Super admins switch strict separation of duties on as the team grows. */
function SeparationCard({ strict, conflicts, onChanged }: { strict: boolean; conflicts: { userId: string; fullName: string; permissions: [string, string] }[]; onChanged: () => void }) {
  const toast = useToast();
  const { me } = useAdmin();
  const [busy, setBusy] = useState(false);
  const isSuper = me?.level === 'SUPER_ADMIN';
  async function toggle() {
    setBusy(true);
    try {
      const r = await adminService.setSeparation(!strict);
      toast.success(r.strict ? 'Strict separation of duties is on.' : 'Flexible mode is on.');
      onChanged();
    } catch (e) { if (!(e instanceof ApiError && e.code === 'REAUTH_REQUIRED')) toast.error(errorMessage(e)); } finally { setBusy(false); }
  }
  return (
    <SectionCard className="mb-6" title="Separation of duties" description={strict
      ? 'Strict: nobody may hold conflicting permissions, each step of a payment or refund needs a different person, and nobody approves their own request.'
      : 'Flexible: staff can do everything they were granted, including every step of a payment or refund and approving their own requests. Switch to strict as the team grows.'}
      action={<span className={cn('rounded-full px-3 py-1 text-xs font-bold', strict ? 'bg-blue-50 text-blue-700' : 'bg-marigold-300/40 text-[#7a5200]')}>{strict ? 'Strict' : 'Flexible'}</span>}>
      <div className="space-y-3 p-5">
        {strict && conflicts.length > 0 && (
          <div className="rounded-lg bg-coral-50 px-3 py-2 text-sm">
            <p className="font-semibold text-coral-700">These people still hold combinations that strict mode refuses. Nothing was taken away; fix them on their staff pages.</p>
            <ul className="mt-1 list-disc pl-5 text-ink-soft">{conflicts.map((c, i) => <li key={i}><a className="font-semibold underline" href={`/admin/staff/${c.userId}`}>{c.fullName}</a>: {c.permissions.join(' + ')}</li>)}</ul>
          </div>
        )}
        {isSuper
          ? <div className="flex justify-end"><Button variant={strict ? 'secondary' : 'primary'} onClick={toggle} loading={busy}>{strict ? 'Switch to flexible' : 'Switch to strict'}</Button></div>
          : <p className="text-sm text-ink-muted">Only a super admin can change this.</p>}
      </div>
    </SectionCard>
  );
}

export function SettingsView() {
  const toast = useToast();
  const { data, error, loading, reload } = useFetch(() => adminService.settings());
  const [f, setF] = useState({ accountName: '', accountNumber: '', supportPhone: '', steps: [] as string[] });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (data) setF({ accountName: data.telebirr.accountName, accountNumber: data.telebirr.accountNumber, supportPhone: data.telebirr.supportPhone, steps: data.telebirr.steps }); }, [data]);

  async function save() {
    setBusy(true); setErrors({}); setFormError(null);
    try {
      await adminService.saveTelebirr({ ...f, supportPhone: normalizePhone(f.supportPhone), steps: f.steps.map((s) => s.trim()).filter(Boolean) });
      toast.success('Payment instructions published.');
      void reload();
    } catch (e) {
      if (e instanceof ApiError && e.code === 'REAUTH_REQUIRED') return;
      if (e instanceof ApiError && e.fieldErrors) setErrors(Object.fromEntries(Object.entries(e.fieldErrors).map(([k, v]) => [k, v[0]])));
      setFormError(errorMessage(e));
    } finally { setBusy(false); }
  }

  return (
    <Gate any={['settings.manage']}>
      <AdminHeader eyebrow="Administration" title="Settings" description="Platform-wide settings. Every change is recorded in the audit log." />
      {data && <SeparationCard strict={data.separation.strict} conflicts={data.separation.conflicts} onChanged={() => void reload()} />}
      {loading && !data ? <Skeleton className="h-64" /> : error && !data ? <ErrorState message={error} onRetry={reload} /> : (
        <SectionCard title="Official Telebirr payment instructions" description="Shown to every customer before they pay. Double-check the number: customers will send real money to it.">
          <div className="space-y-4 p-5">
            {formError && <FormAlert>{formError}</FormAlert>}
            {data && !data.telebirr.configured && <p className="rounded-lg bg-marigold-300/40 px-3 py-2 text-sm font-semibold text-[#7a5200]">Not configured yet — customers are told to wait before paying.</p>}
            <div className="grid gap-4 md:grid-cols-3">
              <Field label="Account name" value={f.accountName} onChange={(e) => setF({ ...f, accountName: e.target.value })} error={errors.accountName} />
              <Field label="Telebirr number or merchant code" value={f.accountNumber} onChange={(e) => setF({ ...f, accountNumber: e.target.value })} error={errors.accountNumber} className="font-mono" />
              <Field label="Support phone" value={f.supportPhone} onChange={(e) => setF({ ...f, supportPhone: e.target.value })} error={errors.supportPhone} />
            </div>
            <div>
              <p className="mb-2 text-sm font-semibold">Steps shown to customers</p>
              <ol className="space-y-2">
                {f.steps.map((s, i) => (
                  <li key={i} className="flex gap-2">
                    <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-paper-deep text-sm font-bold">{i + 1}</span>
                    <input aria-label={`Step ${i + 1}`} value={s} onChange={(e) => setF({ ...f, steps: f.steps.map((x, j) => (j === i ? e.target.value : x)) })} className="h-10 flex-1 rounded-lg border border-line-strong px-3 text-sm focus:border-blue-500 focus:outline-none focus:ring-4 focus:ring-blue-500/15" />
                    <button type="button" onClick={() => setF({ ...f, steps: f.steps.filter((_, j) => j !== i) })} className="grid size-10 place-items-center rounded-lg text-ink-muted hover:bg-coral-50 hover:text-coral-700" aria-label={`Remove step ${i + 1}`}><Trash2 className="size-4" aria-hidden /></button>
                  </li>
                ))}
              </ol>
              {f.steps.length < 10 && <Button size="sm" variant="secondary" className="mt-2" onClick={() => setF({ ...f, steps: [...f.steps, ''] })} leadingIcon={<Plus className="size-4" aria-hidden />}>Add step</Button>}
            </div>
            <div className="flex justify-end"><Button onClick={save} loading={busy}>Publish instructions</Button></div>
          </div>
        </SectionCard>
      )}
    </Gate>
  );
}

// ------------------------------------------------------------------ reports

export function ReportsView() {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const range = { from: from ? new Date(from).toISOString() : undefined, to: to ? new Date(`${to}T23:59:59`).toISOString() : undefined };
  const { data, error, loading, reload } = useFetch(() => adminService.reports(range), [from, to]);
  return (
    <Gate any={['reports.read']}>
      <AdminHeader eyebrow="Reports & Analytics" title="Financial reports" description="Verified Telebirr money in and completed refunds out. Pending submissions are never counted."
        action={<a className={buttonStyles('secondary', 'md')} href={`/api/v1/admin/reports/payments.csv${qs(range)}`}><Download className="size-4" aria-hidden />Export verified payments (CSV)</a>} />
      <Card className="mb-6 flex flex-wrap items-end gap-4 p-5">
        <div className="w-44"><Field label="From" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></div>
        <div className="w-44"><Field label="To" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></div>
        {(from || to) && <Button variant="ghost" onClick={() => { setFrom(''); setTo(''); }}>Clear</Button>}
      </Card>
      {loading && !data ? <Skeleton className="h-64" /> : error && !data ? <ErrorState message={error} onRetry={reload} /> : data && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <StatTile label="Verified received" value={etb(data.received)} tone="good" />
            <StatTile label="Refunded" value={etb(data.refunded)} hint={`${data.refundsCompleted} completed refunds`} tone="alert" />
            <StatTile label="Net" value={etb(data.net)} />
          </div>
          <div className="grid gap-6 lg:grid-cols-2">
            <SectionCard title="Last six months"><MonthlyBars data={data.monthly} /></SectionCard>
            <SectionCard title="By payment category">
              <ul className="divide-y divide-line">
                {data.byCategory.map((c) => <li key={c.category} className="flex items-center justify-between px-5 py-3"><span><b>{CATEGORY_LABEL[c.category]}</b><span className="block text-xs text-ink-muted">{c.count} payments</span></span><b className="tabular">{etb(c.total)}</b></li>)}
                {!data.byCategory.length && <li className="px-5 py-6 text-sm text-ink-muted">No verified payments in this period.</li>}
              </ul>
            </SectionCard>
          </div>
        </div>
      )}
    </Gate>
  );
}
