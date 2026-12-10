'use client';

import { ArrowLeft, CheckSquare, ClipboardCheck, MessageSquare, Plus, Scale, Users } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { Pagination } from '@/components/dashboard/pagination';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { FilterSelect, SelectField, Tabs, TextareaField } from '@/components/ui/form-controls';
import { Badge, Card, EmptyState, ErrorState, Skeleton } from '@/components/ui/primitives';
import { Detail, StatusBadge, Timeline } from '@/components/ui/status';
import { useAdmin } from '@/hooks/use-admin';
import { useFetch } from '@/hooks/use-fetch';
import { useToast } from '@/hooks/use-toast';
import { errorMessage } from '@/lib/forms';
import { CATEGORY_LABEL, etb, humanize, PRIORITY_TONE } from '@/lib/format';
import { fromAddisInput, toAddisInput } from '@/lib/time';
import { cn, formatDate, timeAgo } from '@/lib/utils';
import { adminService } from '@/services/admin';
import type { Approval, Dispute, Task, TaskPriority, TaskStatus } from '@/types/admin';
import { ActionDialog, AdminHeader, DataTable, Gate, SearchBox, SectionCard, Toolbar, useAction } from './ui';

// ------------------------------------------------------------------ approvals

const APPROVAL_LABEL: Record<Approval['type'], string> = { AUCTION_CANCEL: 'Cancel auction', BID_VOID: 'Void a bid', PAYMENT_REOPEN: 'Reopen a payment' };
const entityHref = (a: Approval) => a.entityType === 'Auction' ? `/admin/auctions/${a.entityId}` : a.entityType === 'Payment' ? `/admin/payments/${a.entityId}` : a.entityType === 'Bid' && a.payload?.auctionId ? `/admin/auctions/${a.payload.auctionId}` : null;

export function ApprovalsInbox() {
  const [status, setStatus] = useState('PENDING');
  const [page, setPage] = useState(1);
  const [deciding, setDeciding] = useState<{ a: Approval; approve: boolean } | null>(null);
  const { busy, run } = useAction();
  const { data, error, loading, reload } = useFetch(() => adminService.approvals({ status, page, limit: 20 }), [status, page]);
  return (
    <>
      <AdminHeader eyebrow="Four-eyes control" title="Approvals" description="Sensitive operations wait here until a second, authorised person approves them. Nobody can approve their own request." />
      <Card>
        <Toolbar><Tabs label="Approval status" value={status} onChange={(v) => { setStatus(v); setPage(1); }} tabs={[{ value: 'PENDING', label: 'Pending' }, { value: 'APPROVED', label: 'Approved' }, { value: 'REJECTED', label: 'Rejected' }, { value: '', label: 'All' }]} /></Toolbar>
        {loading && !data ? <div className="p-5"><Skeleton className="h-24" /></div> : error && !data ? <ErrorState message={error} onRetry={reload} />
          : !data?.items.length ? <EmptyState icon={<ClipboardCheck className="size-7" aria-hidden />} title="Nothing waiting">Requests you can decide, and requests you made, appear here.</EmptyState> : (
            <ul className="divide-y divide-line">
              {data.items.map((a) => {
                const href = entityHref(a);
                return (
                  <li key={a.id} className="flex flex-wrap items-start justify-between gap-4 px-5 py-4">
                    <div className="min-w-0 max-w-2xl">
                      <div className="flex flex-wrap items-center gap-2"><b>{APPROVAL_LABEL[a.type]}</b><StatusBadge status={a.status} context="approval" />{href && <Link href={href} className="text-sm font-semibold text-blue-700 hover:underline">Open record</Link>}</div>
                      <p className="mt-1 text-sm text-ink-soft">{a.reason}</p>
                      {a.payload && <p className="mt-1 text-xs text-ink-muted">{Object.entries(a.payload).filter(([k]) => k !== 'auctionId').map(([k, v]) => `${humanize(k)}: ${v}`).join(' · ')}</p>}
                      <p className="mt-1 text-xs text-ink-muted">Requested by {a.requestedBy.fullName} {timeAgo(a.createdAt)}{a.decidedBy ? ` · decided by ${a.decidedBy.fullName}${a.decisionNote ? `: ${a.decisionNote}` : ''}` : ''}</p>
                    </div>
                    <div className="flex gap-2">
                      {a.canDecide && <><Button size="sm" onClick={() => setDeciding({ a, approve: true })}>Approve</Button><Button size="sm" variant="dangerOutline" onClick={() => setDeciding({ a, approve: false })}>Reject</Button></>}
                      {a.status === 'PENDING' && !a.canDecide && <Button size="sm" variant="ghost" loading={busy === a.id} onClick={() => run(a.id, () => adminService.decideApproval(a.id, 'cancel'), 'Request withdrawn.', reload)}>Withdraw</Button>}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        {data && <Pagination page={page} limit={20} total={data.total} onPage={setPage} />}
      </Card>
      <ActionDialog open={!!deciding} onClose={() => setDeciding(null)} title={deciding?.approve ? `Approve: ${deciding && APPROVAL_LABEL[deciding.a.type]}` : 'Reject request'}
        description={!deciding?.approve ? undefined : deciding.a.type === 'AUCTION_CANCEL' && deciding.a.payload?.refunds
          ? `Approving cancels the auction now and refunds every verified fee at once (${String(deciding.a.payload.refunds)}). Chapa payments are sent back automatically, without a further approval. You are recorded as the approver of the cancellation and its refunds.`
          : 'Approving carries out the operation immediately and records you as the approver.'}
        fields={[{ name: 'note', label: deciding?.approve ? 'Note' : 'Reason', type: 'textarea', required: !deciding?.approve }]}
        submitLabel={deciding?.approve ? 'Approve and carry out' : 'Reject'} variant={deciding?.approve ? 'primary' : 'danger'}
        onSubmit={async (v) => { await adminService.decideApproval(deciding!.a.id, deciding!.approve ? 'approve' : 'reject', v.note); void reload(); }} />
    </>
  );
}

// ------------------------------------------------------------------ disputes

export function DisputesView() {
  const { can, me } = useAdmin();
  const [status, setStatus] = useState('OPEN');
  const [page, setPage] = useState(1);
  const [closing, setClosing] = useState<{ d: Dispute; resolve: boolean } | null>(null);
  const { busy, run } = useAction();
  const { data, error, loading, reload } = useFetch(() => adminService.disputes({ status, page, limit: 20 }), [status, page]);
  return (
    <Gate any={['disputes.read']}>
      <AdminHeader eyebrow="Customer Support" title="Bidding disputes" description="Customers’ reports about bids. Results cannot be finalised while a dispute on the auction is open." />
      <Card>
        <Toolbar><Tabs label="Dispute status" value={status} onChange={(v) => { setStatus(v); setPage(1); }} tabs={[{ value: 'OPEN', label: 'Open' }, { value: 'UNDER_REVIEW', label: 'Under review' }, { value: 'RESOLVED', label: 'Resolved' }, { value: 'DISMISSED', label: 'Dismissed' }]} /></Toolbar>
        {loading && !data ? <div className="p-5"><Skeleton className="h-24" /></div> : error && !data ? <ErrorState message={error} onRetry={reload} />
          : !data?.items.length ? <EmptyState icon={<Scale className="size-7" aria-hidden />} title="No disputes here" /> : (
            <ul className="divide-y divide-line">
              {data.items.map((d) => (
                <li key={d.id} className="px-5 py-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 max-w-3xl">
                      <div className="flex flex-wrap items-center gap-2"><b>{d.subject}</b><StatusBadge status={d.status} /></div>
                      <p className="mt-0.5 text-xs text-ink-muted"><Link href={`/admin/auctions/${d.auction.id}`} className="font-semibold text-blue-700 hover:underline">{d.auction.title}</Link> · {d.raisedBy?.fullName} ({d.raisedBy?.phone}) · {timeAgo(d.createdAt)}{d.assignedTo ? ` · handled by ${d.assignedTo.fullName}` : ''}</p>
                      <p className="mt-2 whitespace-pre-line text-sm text-ink-soft">{d.description}</p>
                      {d.resolution && <p className="mt-2 rounded-lg bg-paper px-3 py-2 text-sm"><b>Outcome:</b> {d.resolution}</p>}
                    </div>
                    {can('disputes.manage') && ['OPEN', 'UNDER_REVIEW'].includes(d.status) && (
                      <div className="flex gap-2">
                        {d.assignedTo?.id !== me?.user.id && <Button size="sm" variant="secondary" loading={busy === d.id} onClick={() => run(d.id, () => adminService.disputeAction(d.id, 'claim'), 'You are handling this dispute.', reload)}>Take it</Button>}
                        {d.assignedTo?.id === me?.user.id && <><Button size="sm" onClick={() => setClosing({ d, resolve: true })}>Resolve</Button><Button size="sm" variant="ghost" onClick={() => setClosing({ d, resolve: false })}>Dismiss</Button></>}
                      </div>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        {data && <Pagination page={page} limit={20} total={data.total} onPage={setPage} />}
      </Card>
      <ActionDialog open={!!closing} onClose={() => setClosing(null)} title={closing?.resolve ? 'Resolve dispute' : 'Dismiss dispute'}
        description="Your answer is sent to the customer. If a bid must be voided, request it from the auction’s Bids tab."
        fields={[{ name: 'resolution', label: 'Outcome', type: 'textarea', required: true, rows: 4 }]} submitLabel={closing?.resolve ? 'Resolve' : 'Dismiss'}
        onSubmit={async (v) => { await adminService.disputeAction(closing!.d.id, closing!.resolve ? 'resolve' : 'dismiss', v); void reload(); }} />
    </Gate>
  );
}

// ------------------------------------------------------------------ tasks

const PRIORITIES: TaskPriority[] = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'];
const TASK_STATUSES: TaskStatus[] = ['OPEN', 'IN_PROGRESS', 'BLOCKED', 'DONE', 'CANCELLED'];

const TASK_EVENT_TITLE = (e: NonNullable<Task['events']>[number]) => {
  switch (e.type) {
    case 'COMMENT': return 'Comment';
    case 'STATUS_CHANGED': return `Status: ${humanize(e.fromValue ?? '')} → ${humanize(e.toValue ?? '')}`;
    case 'ASSIGNED': return `Assigned to ${e.toValue ?? 'nobody'}`;
    case 'REASSIGNED': return `Reassigned: ${e.fromValue ?? 'nobody'} → ${e.toValue ?? 'nobody'}`;
    case 'DEPARTMENT_ASSIGNED': return e.toValue ? `Department: ${e.toValue}` : 'Department removed';
    case 'PRIORITY_CHANGED': return `Priority: ${humanize(e.fromValue ?? '')} → ${humanize(e.toValue ?? '')}`;
    case 'DEADLINE_CHANGED': return e.toValue ? `Deadline: ${formatDate(e.toValue, true)}` : 'Deadline removed';
    case 'REQUIREMENT_CHANGED': return e.toValue ? `Needs permission: ${e.toValue}` : 'Permission requirement removed';
    default: return humanize(e.type);
  }
};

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
    <Dialog open onClose={onClose} title={t?.title ?? 'Task'} size="lg">
      {!t ? <Skeleton className="h-64" /> : (
        <div className="space-y-5">
          <div className="flex flex-wrap gap-2">
            <StatusBadge status={t.status} context="task" /><Badge tone={PRIORITY_TONE[t.priority]}>{humanize(t.priority)} priority</Badge>{t.overdue && <Badge tone="coral">Overdue</Badge>}
            {t.requiredPermission && <Badge tone="blue">Needs {t.requiredPermission}</Badge>}
          </div>
          <p className="whitespace-pre-line text-sm text-ink-soft">{t.description}</p>
          <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <Detail label="Department">{t.department?.name ?? 'None'}</Detail>
            <Detail label="Assignee">{t.assignee?.fullName ?? 'Unassigned'}</Detail>
            <Detail label="Deadline">{t.dueAt ? formatDate(t.dueAt, true) : 'None'}</Detail>
            <Detail label="Created by">{t.createdBy.fullName}</Detail>
          </dl>
          <div className="grid gap-3 sm:grid-cols-3">
            {canStatus && <SelectField label="Status" value={t.status} disabled={busy} onChange={(e) => update({ status: e.target.value }, 'Status updated.')} options={TASK_STATUSES.filter((s) => t.canManage || s !== 'CANCELLED').map((s) => ({ value: s, label: humanize(s) }))} />}
            {t.canManage && <SelectField label="Assignee" value={t.assignee?.id ?? ''} disabled={busy} placeholder="Unassigned" onChange={(e) => update({ assigneeId: e.target.value || null }, 'Reassigned.')} options={people} />}
            {t.canManage && <SelectField label="Department" value={t.department?.id ?? ''} disabled={busy} placeholder="No department" onChange={(e) => update({ departmentId: e.target.value || null }, 'Department changed.')} options={pickers.departmentOptions} />}
            {t.canManage && <SelectField label="Priority" value={t.priority} disabled={busy} onChange={(e) => update({ priority: e.target.value }, 'Priority updated.')} options={PRIORITIES.map((p) => ({ value: p, label: humanize(p) }))} />}
            {t.canManage && (
              <Field key={t.dueAt ?? 'none'} label="Deadline (Addis Ababa time)" type="datetime-local" defaultValue={toAddisInput(t.dueAt)} disabled={busy} optional
                onBlur={(e) => { if (e.target.value !== toAddisInput(t.dueAt)) void update({ dueAt: e.target.value ? fromAddisInput(e.target.value) : null }, 'Deadline updated.'); }} />
            )}
          </div>
          {t.canManage && <p className="text-xs text-ink-muted">Assigning a task never grants permissions. If it names a permission, only people who already hold it can be chosen.</p>}
          <div>
            <p className="mb-3 text-sm font-bold">Activity</p>
            <Timeline items={(t.events ?? []).map((e) => ({ id: e.id, who: e.actor.fullName, when: e.createdAt, note: e.note, title: TASK_EVENT_TITLE(e) }))} />
          </div>
          <div className="flex items-end gap-2">
            <div className="flex-1"><TextareaField label="Add a comment" rows={2} value={note} onChange={(e) => setNote(e.target.value)} /></div>
            <Button onClick={comment} loading={busy} leadingIcon={<MessageSquare className="size-4" aria-hidden />}>Post</Button>
          </div>
        </div>
      )}
    </Dialog>
  );
}

function NewTaskDialog({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const [departmentId, setDepartmentId] = useState('');
  const [assigneeId, setAssigneeId] = useState('');
  const [requiredPermission, setRequiredPermission] = useState('');
  const pickers = useTaskPickers(requiredPermission);
  return (
    <ActionDialog open onClose={onClose} title="New task" size="lg" description="Give it to any department, any staff member, or both. Tasks never grant permissions."
      fields={[
        { name: 'title', label: 'Title', type: 'text', required: true },
        { name: 'description', label: 'What needs doing', type: 'textarea', required: true, rows: 4 },
        { name: 'priority', label: 'Priority', type: 'select', defaultValue: 'MEDIUM', options: PRIORITIES.map((p) => ({ value: p, label: humanize(p) })) },
        { name: 'dueAt', label: 'Deadline', type: 'datetime-local' },
      ]}
      submitLabel="Create task"
      onSubmit={async (v) => {
        if (!departmentId && !assigneeId) throw new Error('Choose a department, a person, or both.');
        await adminService.createTask({ ...v, departmentId: departmentId || undefined, assigneeId: assigneeId || undefined, requiredPermission: requiredPermission || undefined });
        onCreated();
      }}>
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField label="Department" optional value={departmentId} onChange={(e) => setDepartmentId(e.target.value)} placeholder="No department" options={pickers.departmentOptions} />
        <SelectField label="Assign to" optional value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)} placeholder={departmentId ? 'Whole department (unassigned)' : 'Choose a person'} options={pickers.peopleOptions} />
        <div className="sm:col-span-2">
          <SelectField label="Needs permission" optional value={requiredPermission} onChange={(e) => { setRequiredPermission(e.target.value); setAssigneeId(''); }} placeholder="No specific permission"
            hint="When set, only staff who already hold it can be assigned." options={pickers.permissionOptions} />
        </div>
      </div>
    </ActionDialog>
  );
}

export function TaskBoard() {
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
      <AdminHeader eyebrow="Workspace" title="Tasks" description="Work assigned to people and departments across the whole team, with a full history of every change."
        action={can('tasks.manage') && <Button onClick={() => setCreating(true)} leadingIcon={<Plus className="size-4" aria-hidden />}>New task</Button>} />
      <Card>
        <Toolbar>
          <Tabs label="Task scope" value={scope} onChange={(v) => { setScope(v); setPage(1); }} tabs={[{ value: 'mine', label: 'Assigned to me' }, { value: 'department', label: 'My departments' }, { value: 'created', label: 'Created by me' }, ...(seesAll ? [{ value: 'all' as const, label: 'All' }] : [])]} />
          <FilterSelect label="State" value={state} onChange={(v) => { setState(v); setPage(1); }} options={[{ value: 'open', label: 'Open' }, { value: 'closed', label: 'Done or cancelled' }, { value: '', label: 'All' }]} />
        </Toolbar>
        <DataTable rows={data?.items} loading={loading} error={error} onRetry={reload} onRowClick={(t) => setOpenId(t.id)}
          empty={<EmptyState icon={<CheckSquare className="size-7" aria-hidden />} title="No tasks here" />}
          columns={[
            { key: 'title', header: 'Task', cell: (t: Task) => <span><b>{t.title}</b><span className="block text-xs text-ink-muted">{t.department?.name ?? 'No department'}</span></span> },
            { key: 'assignee', header: 'Assignee', cell: (t: Task) => t.assignee?.fullName ?? <span className="text-ink-muted">Unassigned</span> },
            { key: 'priority', header: 'Priority', cell: (t: Task) => <Badge tone={PRIORITY_TONE[t.priority]}>{humanize(t.priority)}</Badge> },
            { key: 'due', header: 'Deadline', hideOnMobile: true, cell: (t: Task) => t.dueAt ? <span className={cn('text-xs', t.overdue && 'font-bold text-coral-700')}>{formatDate(t.dueAt, true)}</span> : '—' },
            { key: 'status', header: 'Status', cell: (t: Task) => <StatusBadge status={t.status} context="task" /> },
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
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const { data, error, loading, reload } = useFetch(() => adminService.customers({ q, status, page, limit: 25 }), [q, status, page]);
  return (
    <Gate any={['customers.read']}>
      <AdminHeader eyebrow="Customer Registration & Verification" title="Customers" />
      <Card>
        <Toolbar>
          <SearchBox placeholder="Name, email or phone" onSearch={(v) => { setQ(v); setPage(1); }} />
          <FilterSelect label="Status" value={status} onChange={(v) => { setStatus(v); setPage(1); }} options={[{ value: '', label: 'Any status' }, { value: 'ACTIVE', label: 'Active' }, { value: 'SUSPENDED', label: 'Suspended' }]} />
        </Toolbar>
        <DataTable rows={data?.items} loading={loading} error={error} onRetry={reload} rowHref={(c: any) => `/admin/customers/${c.id}`}
          empty={<EmptyState icon={<Users className="size-7" aria-hidden />} title="No customers found" />}
          columns={[
            { key: 'name', header: 'Customer', cell: (c: any) => <span><b>{c.fullName}</b><span className="block text-xs text-ink-muted">{c.email}</span></span> },
            { key: 'phone', header: 'Phone', cell: (c: any) => <span className="font-mono text-xs">{c.phone}</span> },
            { key: 'regs', header: 'Registrations', hideOnMobile: true, cell: (c: any) => <span className="tabular">{c._count.registrations}</span> },
            { key: 'bids', header: 'Bids', hideOnMobile: true, cell: (c: any) => <span className="tabular">{c._count.bids}</span> },
            { key: 'joined', header: 'Joined', hideOnMobile: true, cell: (c: any) => <span className="text-xs">{formatDate(c.createdAt)}</span> },
            { key: 'status', header: 'Status', cell: (c: any) => <StatusBadge status={c.status} /> },
          ]} />
        {data && <Pagination page={page} limit={25} total={data.total} onPage={setPage} />}
      </Card>
    </Gate>
  );
}

export function CustomerDetail({ id }: { id: string }) {
  const { can } = useAdmin();
  const { data: c, error, loading, reload } = useFetch(() => adminService.customer(id), [id]);
  const [dialog, setDialog] = useState(false);
  if (loading && !c) return <Skeleton className="h-96" />;
  if (error || !c) return <ErrorState message={error ?? 'Not found'} onRetry={reload} />;
  const suspend = c.status === 'ACTIVE';
  return (
    <Gate any={['customers.read']}>
      <Link href="/admin/customers" className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-blue-700 hover:underline"><ArrowLeft className="size-4" aria-hidden />Customers</Link>
      <AdminHeader title={c.fullName} description={`${c.email} · ${c.phone}`} action={can('customers.manage') && <Button variant={suspend ? 'dangerOutline' : 'primary'} onClick={() => setDialog(true)}>{suspend ? 'Suspend account' : 'Reactivate account'}</Button>} />
      <div className="space-y-6">
        <SectionCard title="Account">
          <dl className="grid grid-cols-2 gap-5 p-5 md:grid-cols-4">
            <Detail label="Status"><StatusBadge status={c.status} /></Detail>
            <Detail label="Joined">{formatDate(c.createdAt)}</Detail>
            <Detail label="Last sign-in">{c.lastLoginAt ? formatDate(c.lastLoginAt, true) : '—'}</Detail>
            <Detail label="Telegram">{c.telegramUsername ? `@${c.telegramUsername}` : '—'}</Detail>
            <Detail label="Bids placed">{c._count.bids}</Detail>
          </dl>
        </SectionCard>
        <SectionCard title="Auction registrations">
          <DataTable rows={c.registrations} empty={<p className="px-5 py-6 text-sm text-ink-muted">None.</p>} columns={[
            { key: 'a', header: 'Auction', cell: (r: any) => <Link href={`/admin/auctions/${r.auction.id}`} className="font-semibold hover:underline">{r.auction.title}</Link> },
            { key: 'n', header: 'Bidder', cell: (r: any) => `#${r.bidderNumber}` },
            { key: 's', header: 'Status', cell: (r: any) => <StatusBadge status={r.status} /> },
            { key: 'o', header: 'Outcome', cell: (r: any) => r.outcome ?? '—' },
          ]} />
        </SectionCard>
        {c.payments && (
          <SectionCard title="Payments">
            <DataTable rows={c.payments} rowHref={(p: any) => `/admin/payments/${p.id}`} empty={<p className="px-5 py-6 text-sm text-ink-muted">None.</p>} columns={[
              { key: 'r', header: 'Reference', cell: (p: any) => <span className="font-mono">{p.reference}</span> },
              { key: 'c', header: 'Category', cell: (p: any) => CATEGORY_LABEL[p.category] },
              { key: 'a', header: 'Amount', cell: (p: any) => etb(p.submittedAmount) },
              { key: 's', header: 'Status', cell: (p: any) => <StatusBadge status={p.status} context="payment" /> },
            ]} />
          </SectionCard>
        )}
        {c.refunds && c.refunds.length > 0 && (
          <SectionCard title="Refunds">
            <DataTable rows={c.refunds} rowHref={(r: any) => `/admin/refunds/${r.id}`} empty={null} columns={[
              { key: 'a', header: 'Amount', cell: (r: any) => etb(r.approvedAmount ?? r.requestedAmount) },
              { key: 'd', header: 'Opened', cell: (r: any) => formatDate(r.createdAt) },
              { key: 's', header: 'Status', cell: (r: any) => <StatusBadge status={r.status} context="refund" /> },
            ]} />
          </SectionCard>
        )}
      </div>
      <ActionDialog open={dialog} onClose={() => setDialog(false)} title={suspend ? 'Suspend this customer' : 'Reactivate this customer'}
        description={suspend ? 'They are signed out everywhere and cannot sign in or bid until reactivated. Their bids in auctions without a final result are voided at once and cannot be restored.' : undefined}
        fields={[{ name: 'reason', label: 'Reason (sent to the customer and recorded)', type: 'textarea', required: true }]} submitLabel={suspend ? 'Suspend' : 'Reactivate'} variant={suspend ? 'danger' : 'primary'}
        onSubmit={async (v) => { await adminService.customerStatus(id, suspend ? 'SUSPENDED' : 'ACTIVE', v.reason); void reload(); }} />
    </Gate>
  );
}

