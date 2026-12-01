'use client';

import { ArrowLeft, CheckSquare, ClipboardCheck, MessageSquare, Plus, Scale, Users } from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useState } from 'react';
import { Pagination } from '@/components/dashboard/pagination';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { FilterSelect, SelectField, Tabs, TextareaField } from '@/components/ui/form-controls';
import { Badge, Card, EmptyState, ErrorState, Skeleton } from '@/components/ui/primitives';
import { Detail, StatusBadge, Timeline, useEnumLabel, useStatusLabel } from '@/components/ui/status';
import { useDateFormat } from '@/hooks/use-date-format';
import { useAdmin } from '@/hooks/use-admin';
import { useFetch } from '@/hooks/use-fetch';
import { useToast } from '@/hooks/use-toast';
import { errorMessage } from '@/lib/forms';
import { etb, fromLocalInput, humanize, PRIORITY_TONE, toLocalInput } from '@/lib/format';
import { cn } from '@/lib/utils';
import { adminService } from '@/services/admin';
import type { Approval, Dispute, Task, TaskPriority, TaskStatus } from '@/types/admin';
import { ActionDialog, AdminHeader, DataTable, Gate, SearchBox, SectionCard, Toolbar, useAction } from './ui';

// ------------------------------------------------------------------ approvals

const entityHref = (a: Approval) => a.entityType === 'Auction' ? `/admin/auctions/${a.entityId}` : a.entityType === 'Payment' ? `/admin/payments/${a.entityId}` : a.entityType === 'Bid' && a.payload?.auctionId ? `/admin/auctions/${a.payload.auctionId}` : null;

export function ApprovalsInbox() {
  const t = useTranslations('admin.approvals');
  const fmt = useDateFormat();
  const typeLabel = (type: Approval['type']) => t(`types.${type}`);
  const [status, setStatus] = useState('PENDING');
  const [page, setPage] = useState(1);
  const [deciding, setDeciding] = useState<{ a: Approval; approve: boolean } | null>(null);
  const { busy, run } = useAction();
  const { data, error, loading, reload } = useFetch(() => adminService.approvals({ status, page, limit: 20 }), [status, page]);
  return (
    <>
      <AdminHeader eyebrow={t('eyebrow')} title={t('title')} description={t('description')} />
      <Card>
        <Toolbar><Tabs label={t('statusLabel')} value={status} onChange={(v) => { setStatus(v); setPage(1); }} tabs={[{ value: 'PENDING', label: t('pending') }, { value: 'APPROVED', label: t('approved') }, { value: 'REJECTED', label: t('rejected') }, { value: '', label: t('all') }]} /></Toolbar>
        {loading && !data ? <div className="p-5"><Skeleton className="h-24" /></div> : error && !data ? <ErrorState message={error} onRetry={reload} />
          : !data?.items.length ? <EmptyState icon={<ClipboardCheck className="size-7" aria-hidden />} title={t('empty')}>{t('emptyBody')}</EmptyState> : (
            <ul className="divide-y divide-line">
              {data.items.map((a) => {
                const href = entityHref(a);
                return (
                  <li key={a.id} className="flex flex-wrap items-start justify-between gap-4 px-5 py-4">
                    <div className="min-w-0 max-w-2xl">
                      <div className="flex flex-wrap items-center gap-2"><b>{typeLabel(a.type)}</b><StatusBadge status={a.status} context="approval" />{href && <Link href={href} className="text-sm font-semibold text-blue-700 hover:underline">{t('openRecord')}</Link>}</div>
                      <p className="mt-1 text-sm text-ink-soft">{a.reason}</p>
                      {a.payload && <p className="mt-1 text-xs text-ink-muted">{Object.entries(a.payload).filter(([k]) => k !== 'auctionId').map(([k, v]) => `${humanize(k)}: ${v}`).join(' · ')}</p>}
                      <p className="mt-1 text-xs text-ink-muted">{t('requestedBy', { name: a.requestedBy.fullName, when: fmt.timeAgo(a.createdAt) })}{a.decidedBy ? ` · ${t('decidedBy', { name: a.decidedBy.fullName })}${a.decisionNote ? `: ${a.decisionNote}` : ''}` : ''}</p>
                    </div>
                    <div className="flex gap-2">
                      {a.canDecide && <><Button size="sm" onClick={() => setDeciding({ a, approve: true })}>{t('approve')}</Button><Button size="sm" variant="dangerOutline" onClick={() => setDeciding({ a, approve: false })}>{t('reject')}</Button></>}
                      {a.status === 'PENDING' && !a.canDecide && <Button size="sm" variant="ghost" loading={busy === a.id} onClick={() => run(a.id, () => adminService.decideApproval(a.id, 'cancel'), t('withdrawn'), reload)}>{t('withdraw')}</Button>}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        {data && <Pagination page={page} limit={20} total={data.total} onPage={setPage} />}
      </Card>
      <ActionDialog open={!!deciding} onClose={() => setDeciding(null)} title={deciding?.approve ? t('approveTitle', { type: typeLabel(deciding.a.type) }) : t('rejectTitle')}
        description={deciding?.approve ? t('approveDescription') : undefined}
        fields={[{ name: 'note', label: deciding?.approve ? t('note') : t('reason'), type: 'textarea', required: !deciding?.approve }]}
        submitLabel={deciding?.approve ? t('approveSubmit') : t('reject')} variant={deciding?.approve ? 'primary' : 'danger'}
        onSubmit={async (v) => { await adminService.decideApproval(deciding!.a.id, deciding!.approve ? 'approve' : 'reject', v.note); void reload(); }} />
    </>
  );
}

// ------------------------------------------------------------------ disputes

export function DisputesView() {
  const t = useTranslations('admin.disputes');
  const fmt = useDateFormat();
  const { can, me } = useAdmin();
  const [status, setStatus] = useState('OPEN');
  const [page, setPage] = useState(1);
  const [closing, setClosing] = useState<{ d: Dispute; resolve: boolean } | null>(null);
  const { busy, run } = useAction();
  const { data, error, loading, reload } = useFetch(() => adminService.disputes({ status, page, limit: 20 }), [status, page]);
  return (
    <Gate any={['disputes.read']}>
      <AdminHeader eyebrow={t('eyebrow')} title={t('title')} description={t('description')} />
      <Card>
        <Toolbar><Tabs label={t('statusLabel')} value={status} onChange={(v) => { setStatus(v); setPage(1); }} tabs={[{ value: 'OPEN', label: t('open') }, { value: 'UNDER_REVIEW', label: t('underReview') }, { value: 'RESOLVED', label: t('resolved') }, { value: 'DISMISSED', label: t('dismissed') }]} /></Toolbar>
        {loading && !data ? <div className="p-5"><Skeleton className="h-24" /></div> : error && !data ? <ErrorState message={error} onRetry={reload} />
          : !data?.items.length ? <EmptyState icon={<Scale className="size-7" aria-hidden />} title={t('empty')} /> : (
            <ul className="divide-y divide-line">
              {data.items.map((d) => (
                <li key={d.id} className="px-5 py-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 max-w-3xl">
                      <div className="flex flex-wrap items-center gap-2"><b>{d.subject}</b><StatusBadge status={d.status} /></div>
                      <p className="mt-0.5 text-xs text-ink-muted"><Link href={`/admin/auctions/${d.auction.id}`} className="font-semibold text-blue-700 hover:underline">{d.auction.title}</Link> · {d.raisedBy?.fullName} ({d.raisedBy?.phone}) · {fmt.timeAgo(d.createdAt)}{d.assignedTo ? ` · ${t('handledBy', { name: d.assignedTo.fullName })}` : ''}</p>
                      <p className="mt-2 whitespace-pre-line text-sm text-ink-soft">{d.description}</p>
                      {d.resolution && <p className="mt-2 rounded-lg bg-paper px-3 py-2 text-sm"><b>{t('outcome')}:</b> {d.resolution}</p>}
                    </div>
                    {can('disputes.manage') && ['OPEN', 'UNDER_REVIEW'].includes(d.status) && (
                      <div className="flex gap-2">
                        {d.assignedTo?.id !== me?.user.id && <Button size="sm" variant="secondary" loading={busy === d.id} onClick={() => run(d.id, () => adminService.disputeAction(d.id, 'claim'), t('claimed'), reload)}>{t('take')}</Button>}
                        {d.assignedTo?.id === me?.user.id && <><Button size="sm" onClick={() => setClosing({ d, resolve: true })}>{t('resolve')}</Button><Button size="sm" variant="ghost" onClick={() => setClosing({ d, resolve: false })}>{t('dismiss')}</Button></>}
                      </div>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        {data && <Pagination page={page} limit={20} total={data.total} onPage={setPage} />}
      </Card>
      <ActionDialog open={!!closing} onClose={() => setClosing(null)} title={closing?.resolve ? t('resolveTitle') : t('dismissTitle')}
        description={t('closeDescription')}
        fields={[{ name: 'resolution', label: t('outcome'), type: 'textarea', required: true, rows: 4 }]} submitLabel={closing?.resolve ? t('resolve') : t('dismiss')}
        onSubmit={async (v) => { await adminService.disputeAction(closing!.d.id, closing!.resolve ? 'resolve' : 'dismiss', v); void reload(); }} />
    </Gate>
  );
}

// ------------------------------------------------------------------ tasks

const PRIORITIES: TaskPriority[] = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'];
const TASK_STATUSES: TaskStatus[] = ['OPEN', 'IN_PROGRESS', 'BLOCKED', 'DONE', 'CANCELLED'];

/** Task history lines, in the reader's language. */
function useTaskEventTitle() {
  const t = useTranslations('admin.tasks.events');
  const tc = useTranslations('admin.common');
  const label = useStatusLabel();
  const enumLabel = useEnumLabel();
  const fmt = useDateFormat();
  const who = (v: string | null | undefined) => v ?? tc('none');
  return (e: NonNullable<Task['events']>[number]) => {
    switch (e.type) {
      case 'COMMENT': return t('comment');
      case 'CREATED': return t('created');
      case 'STATUS_CHANGED': return t('status', { from: label(e.fromValue ?? '', 'task'), to: label(e.toValue ?? '', 'task') });
      case 'ASSIGNED': return t('assigned', { to: who(e.toValue) });
      case 'REASSIGNED': return t('reassigned', { from: who(e.fromValue), to: who(e.toValue) });
      case 'DEPARTMENT_ASSIGNED': return e.toValue ? t('department', { name: e.toValue }) : t('departmentRemoved');
      case 'PRIORITY_CHANGED': return t('priority', { from: enumLabel('priority', e.fromValue), to: enumLabel('priority', e.toValue) });
      case 'DEADLINE_CHANGED': return e.toValue ? t('deadline', { date: fmt.dateTime(e.toValue) }) : t('deadlineRemoved');
      case 'REQUIREMENT_CHANGED': return e.toValue ? t('requirement', { permission: e.toValue }) : t('requirementRemoved');
      default: return humanize(e.type);
    }
  };
}

/** Pickers for any department and any active staff member: tasks cross department lines freely. */
function useTaskPickers(requiredPermission?: string | null) {
  const departments = useFetch(() => adminService.departments());
  const people = useFetch(() => adminService.assignable(requiredPermission || undefined), [requiredPermission ?? '']);
  const catalog = useFetch(() => adminService.catalog());
  return {
    departmentOptions: (departments.data ?? []).filter((d) => d.isActive).map((d) => ({ value: d.id, label: d.name })),
    peopleOptions: (people.data ?? []).map((m) => ({ value: m.id, label: m.fullName })),
    permissionOptions: (catalog.data?.permissions ?? []).filter((p) => p.key !== 'admin.access').map((p) => ({ value: p.key, label: `${p.key} — ${p.description}` })),
  };
}

function TaskDrawer({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const tt = useTranslations('admin.tasks');
  const tc = useTranslations('admin.common');
  const statusLabel = useStatusLabel();
  const enumLabel = useEnumLabel();
  const eventTitle = useTaskEventTitle();
  const fmt = useDateFormat();
  const toast = useToast();
  const { me } = useAdmin();
  const { data: t, reload } = useFetch(() => adminService.task(id), [id]);
  const pickers = useTaskPickers(t?.requiredPermission);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  async function update(body: Record<string, unknown>, msg: string) {
    setBusy(true);
    try { await adminService.updateTask(id, body); toast.success(msg); await reload(); onChanged(); } catch (e) { toast.error(errorMessage(e)); } finally { setBusy(false); }
  }
  async function comment() {
    if (!note.trim()) return;
    setBusy(true);
    try { await adminService.commentTask(id, note.trim()); setNote(''); await reload(); } catch (e) { toast.error(errorMessage(e)); } finally { setBusy(false); }
  }
  const canStatus = t && (t.canManage || t.assignee?.id === me?.user.id);
  // Keep the current assignee selectable even if they no longer match the permission filter.
  const people = t?.assignee && !pickers.peopleOptions.some((p) => p.value === t.assignee!.id) ? [{ value: t.assignee.id, label: t.assignee.fullName }, ...pickers.peopleOptions] : pickers.peopleOptions;
  return (
    <Dialog open onClose={onClose} title={t?.title ?? tt('task')} size="lg">
      {!t ? <Skeleton className="h-64" /> : (
        <div className="space-y-5">
          <div className="flex flex-wrap gap-2">
            <StatusBadge status={t.status} context="task" /><Badge tone={PRIORITY_TONE[t.priority]}>{tt('priorityBadge', { priority: enumLabel('priority', t.priority) })}</Badge>{t.overdue && <Badge tone="coral">{tt('overdue')}</Badge>}
            {t.requiredPermission && <Badge tone="blue">{tt('needs', { permission: t.requiredPermission })}</Badge>}
          </div>
          <p className="whitespace-pre-line text-sm text-ink-soft">{t.description}</p>
          <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <Detail label={tt('department')}>{t.department?.name ?? tc('none')}</Detail>
            <Detail label={tt('assignee')}>{t.assignee?.fullName ?? tc('unassigned')}</Detail>
            <Detail label={tt('deadline')}>{t.dueAt ? fmt.dateTime(t.dueAt) : tc('none')}</Detail>
            <Detail label={tt('createdBy')}>{t.createdBy.fullName}</Detail>
          </dl>
          <div className="grid gap-3 sm:grid-cols-3">
            {canStatus && <SelectField label={tt('status')} value={t.status} disabled={busy} onChange={(e) => update({ status: e.target.value }, tt('statusUpdated'))} options={TASK_STATUSES.filter((s) => t.canManage || s !== 'CANCELLED').map((s) => ({ value: s, label: statusLabel(s, 'task') }))} />}
            {t.canManage && <SelectField label={tt('assignee')} value={t.assignee?.id ?? ''} disabled={busy} placeholder={tc('unassigned')} onChange={(e) => update({ assigneeId: e.target.value || null }, tt('reassigned'))} options={people} />}
            {t.canManage && <SelectField label={tt('department')} value={t.department?.id ?? ''} disabled={busy} placeholder={tt('noDepartment')} onChange={(e) => update({ departmentId: e.target.value || null }, tt('departmentChanged'))} options={pickers.departmentOptions} />}
            {t.canManage && <SelectField label={tt('priority')} value={t.priority} disabled={busy} onChange={(e) => update({ priority: e.target.value }, tt('priorityUpdated'))} options={PRIORITIES.map((p) => ({ value: p, label: enumLabel('priority', p) }))} />}
            {t.canManage && (
              <Field key={t.dueAt ?? 'none'} label={tt('deadline')} type="datetime-local" defaultValue={toLocalInput(t.dueAt)} disabled={busy} optional
                onBlur={(e) => { if (e.target.value !== toLocalInput(t.dueAt)) void update({ dueAt: e.target.value ? fromLocalInput(e.target.value) : null }, tt('deadlineUpdated')); }} />
            )}
          </div>
          {t.canManage && <p className="text-xs text-ink-muted">{tt('assignNote')}</p>}
          <div>
            <p className="mb-3 text-sm font-bold">{tt('activity')}</p>
            <Timeline items={(t.events ?? []).map((e) => ({ id: e.id, who: e.actor.fullName, when: e.createdAt, note: e.note, title: eventTitle(e) }))} />
          </div>
          <div className="flex items-end gap-2">
            <div className="flex-1"><TextareaField label={tt('addComment')} rows={2} value={note} onChange={(e) => setNote(e.target.value)} /></div>
            <Button onClick={comment} loading={busy} leadingIcon={<MessageSquare className="size-4" aria-hidden />}>{tt('post')}</Button>
          </div>
        </div>
      )}
    </Dialog>
  );
}

function NewTaskDialog({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const t = useTranslations('admin.tasks');
  const enumLabel = useEnumLabel();
  const [departmentId, setDepartmentId] = useState('');
  const [assigneeId, setAssigneeId] = useState('');
  const [requiredPermission, setRequiredPermission] = useState('');
  const pickers = useTaskPickers(requiredPermission);
  return (
    <ActionDialog open onClose={onClose} title={t('newTask')} size="lg" description={t('newDescription')}
      fields={[
        { name: 'title', label: t('titleField'), type: 'text', required: true },
        { name: 'description', label: t('whatField'), type: 'textarea', required: true, rows: 4 },
        { name: 'priority', label: t('priority'), type: 'select', defaultValue: 'MEDIUM', options: PRIORITIES.map((p) => ({ value: p, label: enumLabel('priority', p) })) },
        { name: 'dueAt', label: t('deadline'), type: 'datetime-local' },
      ]}
      submitLabel={t('create')}
      onSubmit={async (v) => {
        if (!departmentId && !assigneeId) throw new Error(t('chooseTarget'));
        await adminService.createTask({ ...v, departmentId: departmentId || undefined, assigneeId: assigneeId || undefined, requiredPermission: requiredPermission || undefined });
        onCreated();
      }}>
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField label={t('department')} optional value={departmentId} onChange={(e) => setDepartmentId(e.target.value)} placeholder={t('noDepartment')} options={pickers.departmentOptions} />
        <SelectField label={t('assignTo')} optional value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)} placeholder={departmentId ? t('wholeDepartment') : t('choosePerson')} options={pickers.peopleOptions} />
        <div className="sm:col-span-2">
          <SelectField label={t('needsPermission')} optional value={requiredPermission} onChange={(e) => { setRequiredPermission(e.target.value); setAssigneeId(''); }} placeholder={t('noPermission')}
            hint={t('permissionHint')} options={pickers.permissionOptions} />
        </div>
      </div>
    </ActionDialog>
  );
}

export function TaskBoard() {
  const t = useTranslations('admin.tasks');
  const tc = useTranslations('admin.common');
  const enumLabel = useEnumLabel();
  const fmt = useDateFormat();
  const { can } = useAdmin();
  const seesAll = can('tasks.read', 'tasks.manage');
  const [scope, setScope] = useState<'mine' | 'department' | 'created' | 'all'>('mine');
  const [state, setState] = useState('open');
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const { data, error, loading, reload } = useFetch(() => adminService.tasks({ scope, state, page, limit: 25 }), [scope, state, page]);

  return (
    <>
      <AdminHeader eyebrow={t('eyebrow')} title={t('title')} description={t('description')}
        action={can('tasks.manage') && <Button onClick={() => setCreating(true)} leadingIcon={<Plus className="size-4" aria-hidden />}>{t('newTask')}</Button>} />
      <Card>
        <Toolbar>
          <Tabs label={t('scope')} value={scope} onChange={(v) => { setScope(v); setPage(1); }} tabs={[{ value: 'mine', label: t('mine') }, { value: 'department', label: t('myDepartments') }, { value: 'created', label: t('createdByMe') }, ...(seesAll ? [{ value: 'all' as const, label: tc('all') }] : [])]} />
          <FilterSelect label={t('state')} value={state} onChange={(v) => { setState(v); setPage(1); }} options={[{ value: 'open', label: t('open') }, { value: 'closed', label: t('closed') }, { value: '', label: tc('all') }]} />
        </Toolbar>
        <DataTable rows={data?.items} loading={loading} error={error} onRetry={reload} onRowClick={(t) => setOpenId(t.id)}
          empty={<EmptyState icon={<CheckSquare className="size-7" aria-hidden />} title={t('empty')} />}
          columns={[
            { key: 'title', header: t('task'), cell: (x: Task) => <span><b>{x.title}</b><span className="block text-xs text-ink-muted">{x.department?.name ?? t('noDepartment')}</span></span> },
            { key: 'assignee', header: t('assignee'), cell: (x: Task) => x.assignee?.fullName ?? <span className="text-ink-muted">{tc('unassigned')}</span> },
            { key: 'priority', header: t('priority'), cell: (x: Task) => <Badge tone={PRIORITY_TONE[x.priority]}>{enumLabel('priority', x.priority)}</Badge> },
            { key: 'due', header: t('deadline'), hideOnMobile: true, cell: (x: Task) => x.dueAt ? <span className={cn('text-xs', x.overdue && 'font-bold text-coral-700')}>{fmt.dateTime(x.dueAt)}</span> : '—' },
            { key: 'status', header: t('status'), cell: (x: Task) => <StatusBadge status={x.status} context="task" /> },
          ]} />
        {data && <Pagination page={page} limit={25} total={data.total} onPage={setPage} />}
      </Card>
      {openId && <TaskDrawer id={openId} onClose={() => setOpenId(null)} onChanged={reload} />}
      {creating && <NewTaskDialog onClose={() => setCreating(false)} onCreated={() => void reload()} />}
    </>
  );
}

// ------------------------------------------------------------------ customers

export function CustomerList() {
  const t = useTranslations('admin.customers');
  const fmt = useDateFormat();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const { data, error, loading, reload } = useFetch(() => adminService.customers({ q, status, page, limit: 25 }), [q, status, page]);
  return (
    <Gate any={['customers.read']}>
      <AdminHeader eyebrow={t('eyebrow')} title={t('title')} />
      <Card>
        <Toolbar>
          <SearchBox placeholder={t('search')} onSearch={(v) => { setQ(v); setPage(1); }} />
          <FilterSelect label={t('status')} value={status} onChange={(v) => { setStatus(v); setPage(1); }} options={[{ value: '', label: t('anyStatus') }, { value: 'ACTIVE', label: t('active') }, { value: 'SUSPENDED', label: t('suspended') }]} />
        </Toolbar>
        <DataTable rows={data?.items} loading={loading} error={error} onRetry={reload} rowHref={(c: any) => `/admin/customers/${c.id}`}
          empty={<EmptyState icon={<Users className="size-7" aria-hidden />} title={t('empty')} />}
          columns={[
            { key: 'name', header: t('customer'), cell: (c: any) => <span><b>{c.fullName}</b><span className="block text-xs text-ink-muted">{c.email}</span></span> },
            { key: 'phone', header: t('phone'), cell: (c: any) => <span className="font-mono text-xs">{c.phone}</span> },
            { key: 'regs', header: t('registrations'), hideOnMobile: true, cell: (c: any) => <span className="tabular">{c._count.registrations}</span> },
            { key: 'bids', header: t('bids'), hideOnMobile: true, cell: (c: any) => <span className="tabular">{c._count.bids}</span> },
            { key: 'joined', header: t('joined'), hideOnMobile: true, cell: (c: any) => <span className="text-xs">{fmt.date(c.createdAt)}</span> },
            { key: 'status', header: t('status'), cell: (c: any) => <StatusBadge status={c.status} /> },
          ]} />
        {data && <Pagination page={page} limit={25} total={data.total} onPage={setPage} />}
      </Card>
    </Gate>
  );
}

export function CustomerDetail({ id }: { id: string }) {
  const t = useTranslations('admin.customers');
  const fmt = useDateFormat();
  const enumLabel = useEnumLabel();
  const { can } = useAdmin();
  const { data: c, error, loading, reload } = useFetch(() => adminService.customer(id), [id]);
  const [dialog, setDialog] = useState(false);
  if (loading && !c) return <Skeleton className="h-96" />;
  if (error || !c) return <ErrorState message={error ?? t('notFound')} onRetry={reload} />;
  const suspend = c.status === 'ACTIVE';
  return (
    <Gate any={['customers.read']}>
      <Link href="/admin/customers" className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-blue-700 hover:underline"><ArrowLeft className="size-4" aria-hidden />{t('title')}</Link>
      <AdminHeader title={c.fullName} description={`${c.email} · ${c.phone}`} action={can('customers.manage') && <Button variant={suspend ? 'dangerOutline' : 'primary'} onClick={() => setDialog(true)}>{suspend ? t('suspendAccount') : t('reactivateAccount')}</Button>} />
      <div className="space-y-6">
        <SectionCard title={t('account')}>
          <dl className="grid grid-cols-2 gap-5 p-5 md:grid-cols-4">
            <Detail label={t('status')}><StatusBadge status={c.status} /></Detail>
            <Detail label={t('joined')}>{fmt.date(c.createdAt)}</Detail>
            <Detail label={t('lastSignIn')}>{c.lastLoginAt ? fmt.dateTime(c.lastLoginAt) : '—'}</Detail>
            <Detail label="Telegram">{c.telegramUsername ? `@${c.telegramUsername}` : '—'}</Detail>
            <Detail label={t('bidsPlaced')}>{c._count.bids}</Detail>
          </dl>
        </SectionCard>
        <SectionCard title={t('auctionRegistrations')}>
          <DataTable rows={c.registrations} empty={<p className="px-5 py-6 text-sm text-ink-muted">{t('none')}</p>} columns={[
            { key: 'a', header: t('auction'), cell: (r: any) => <Link href={`/admin/auctions/${r.auction.id}`} className="font-semibold hover:underline">{r.auction.title}</Link> },
            { key: 'n', header: t('bidder'), cell: (r: any) => `#${r.bidderNumber}` },
            { key: 's', header: t('status'), cell: (r: any) => <StatusBadge status={r.status} /> },
            { key: 'o', header: t('outcome'), cell: (r: any) => r.outcome ? enumLabel('outcome', r.outcome) : '—' },
          ]} />
        </SectionCard>
        {c.payments && (
          <SectionCard title={t('payments')}>
            <DataTable rows={c.payments} rowHref={(p: any) => `/admin/payments/${p.id}`} empty={<p className="px-5 py-6 text-sm text-ink-muted">{t('none')}</p>} columns={[
              { key: 'r', header: t('reference'), cell: (p: any) => <span className="font-mono">{p.reference}</span> },
              { key: 'c', header: t('category'), cell: (p: any) => enumLabel('paymentCategory', p.category) },
              { key: 'a', header: t('amount'), cell: (p: any) => etb(p.submittedAmount) },
              { key: 's', header: t('status'), cell: (p: any) => <StatusBadge status={p.status} context="payment" /> },
            ]} />
          </SectionCard>
        )}
        {c.refunds && c.refunds.length > 0 && (
          <SectionCard title={t('refunds')}>
            <DataTable rows={c.refunds} rowHref={(r: any) => `/admin/refunds/${r.id}`} empty={null} columns={[
              { key: 'a', header: t('amount'), cell: (r: any) => etb(r.approvedAmount ?? r.requestedAmount) },
              { key: 'd', header: t('opened'), cell: (r: any) => fmt.date(r.createdAt) },
              { key: 's', header: t('status'), cell: (r: any) => <StatusBadge status={r.status} context="refund" /> },
            ]} />
          </SectionCard>
        )}
      </div>
      <ActionDialog open={dialog} onClose={() => setDialog(false)} title={suspend ? t('suspendTitle') : t('reactivateTitle')}
        description={suspend ? t('suspendDescription') : undefined}
        fields={[{ name: 'reason', label: t('statusReason'), type: 'textarea', required: true }]} submitLabel={suspend ? t('suspend') : t('reactivate')} variant={suspend ? 'danger' : 'primary'}
        onSubmit={async (v) => { await adminService.customerStatus(id, suspend ? 'SUSPENDED' : 'ACTIVE', v.reason); void reload(); }} />
    </Gate>
  );
}

