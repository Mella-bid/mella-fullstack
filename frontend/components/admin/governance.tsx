'use client';

import { ArrowLeft, Building2, KeyRound, Lock, Plus, ShieldAlert, Trash2, UserCog, UserPlus } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { Pagination } from '@/components/dashboard/pagination';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { FilterSelect, SelectField, TextareaField } from '@/components/ui/form-controls';
import { Badge, Card, EmptyState, ErrorState, FormAlert, Skeleton } from '@/components/ui/primitives';
import { Detail, StatusBadge } from '@/components/ui/status';
import { useAdmin } from '@/hooks/use-admin';
import { useFetch } from '@/hooks/use-fetch';
import { useToast } from '@/hooks/use-toast';
import { ApiError } from '@/lib/api';
import { errorMessage } from '@/lib/forms';
import { humanize, LEVEL_LABEL } from '@/lib/format';
import { cn, formatDate } from '@/lib/utils';
import { normalizePhone } from '@/lib/validation';
import { adminService } from '@/services/admin';
import type { PermissionDef, RoleRow, StaffMember } from '@/types/admin';
import { ActionDialog, AdminHeader, DataTable, Gate, SearchBox, SectionCard, Toolbar, useAction } from './ui';

const DOMAIN_LABEL: Record<string, string> = { system: 'Governance', operations: 'Approvals & tasks', auctions: 'Auctions', registration: 'Customers & registration', finance: 'Finance', refunds: 'Refunds', support: 'Support', reports: 'Reports' };

function useCatalog() {
  const { data } = useFetch(() => adminService.catalog());
  return data?.permissions ?? [];
}

/** Grouped checklist of permissions; system-only ones are never selectable. */
function PermissionPicker({ catalog, value, onChange, allowed }: { catalog: PermissionDef[]; value: string[]; onChange: (v: string[]) => void; allowed?: string[] }) {
  const groups = useMemo(() => {
    const g: Record<string, PermissionDef[]> = {};
    for (const p of catalog) if (!p.systemOnly && p.key !== 'admin.access' && (!allowed || allowed.includes(p.key))) (g[p.domain] ??= []).push(p);
    return g;
  }, [catalog, allowed]);
  const toggle = (k: string) => onChange(value.includes(k) ? value.filter((x) => x !== k) : [...value, k]);
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {Object.entries(groups).map(([domain, perms]) => (
        <fieldset key={domain} className="rounded-xl border border-line p-3">
          <legend className="px-1 text-xs font-bold uppercase tracking-wide text-ink-muted">{DOMAIN_LABEL[domain] ?? domain}</legend>
          <ul className="space-y-1.5">
            {perms.map((p) => (
              <li key={p.key}>
                <label className="flex cursor-pointer items-start gap-2.5 rounded-lg px-1.5 py-1 text-sm hover:bg-paper">
                  <input type="checkbox" className="mt-0.5 size-4 accent-blue-600" checked={value.includes(p.key)} onChange={() => toggle(p.key)} />
                  <span><span className="font-mono text-[0.8rem] font-semibold">{p.key}</span>{p.sensitive && <ShieldAlert className="ml-1 inline size-3.5 text-coral-500" aria-label="Sensitive" />}<span className="block text-xs text-ink-soft">{p.description}</span></span>
                </label>
              </li>
            ))}
          </ul>
        </fieldset>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ staff

function CreateStaffDialog({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: () => void }) {
  const toast = useToast();
  const roles = useFetch(() => adminService.roles());
  const departments = useFetch(() => adminService.departments());
  const [f, setF] = useState({ fullName: '', email: '', phone: '', temporaryPassword: '', roleId: '', departmentId: '', position: 'MEMBER' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((s) => ({ ...s, [k]: e.target.value }));
  async function submit() {
    setBusy(true); setErrors({}); setFormError(null);
    try {
      await adminService.createStaff({ fullName: f.fullName, email: f.email, phone: normalizePhone(f.phone), temporaryPassword: f.temporaryPassword, roleId: f.roleId, departments: f.departmentId ? [{ departmentId: f.departmentId, position: f.position }] : [] });
      toast.success('Staff account created. Share the temporary password securely.');
      onCreated();
    } catch (e) {
      if (e instanceof ApiError && e.fieldErrors) setErrors(Object.fromEntries(Object.entries(e.fieldErrors).map(([k, v]) => [k, v[0]])));
      setFormError(errorMessage(e));
    } finally { setBusy(false); }
  }
  return (
    <Dialog open={open} onClose={onClose} title="Add a staff member" size="lg" description="They must set their own password at first sign-in. Staff accounts can never bid.">
      <div className="space-y-4">
        {formError && <FormAlert>{formError}</FormAlert>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Full name" value={f.fullName} onChange={set('fullName')} error={errors.fullName} />
          <Field label="Work email" type="email" value={f.email} onChange={set('email')} error={errors.email} />
          <Field label="Phone" inputMode="tel" value={f.phone} onChange={set('phone')} error={errors.phone} />
          <Field label="Temporary password" type="text" value={f.temporaryPassword} onChange={set('temporaryPassword')} error={errors.temporaryPassword} hint="At least 10 characters with a letter and a number." autoComplete="off" />
          <SelectField label="Role" value={f.roleId} onChange={set('roleId')} placeholder="Choose a role" error={errors.roleId} options={(roles.data ?? []).filter((r) => r.level !== 'CUSTOMER').map((r) => ({ value: r.id, label: `${r.name} · ${LEVEL_LABEL[r.level]}` }))} />
          <div className="grid grid-cols-[minmax(0,1fr)_8rem] gap-2">
            <SelectField label="Department" optional value={f.departmentId} onChange={set('departmentId')} placeholder="None" options={(departments.data ?? []).filter((d) => d.isActive).map((d) => ({ value: d.id, label: d.name }))} />
            <SelectField label="Position" value={f.position} onChange={set('position')} disabled={!f.departmentId} options={[{ value: 'MEMBER', label: 'Member' }, { value: 'HEAD', label: 'Head' }]} />
          </div>
        </div>
        <div className="flex justify-end gap-2"><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={submit} loading={busy}>Create account</Button></div>
      </div>
    </Dialog>
  );
}

export function StaffList() {
  const { can } = useAdmin();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const { data, error, loading, reload } = useFetch(() => adminService.staff({ q, status, page, limit: 25 }), [q, status, page]);
  return (
    <Gate any={['staff.read']}>
      <AdminHeader eyebrow="Administration" title="Staff" description="Everyone with access to the admin workspace, their tier, departments and roles."
        action={can('staff.manage') && <Button onClick={() => setCreating(true)} leadingIcon={<UserPlus className="size-4" aria-hidden />}>Add staff member</Button>} />
      <Card>
        <Toolbar>
          <SearchBox placeholder="Name, email or phone" onSearch={(v) => { setQ(v); setPage(1); }} />
          <FilterSelect label="Status" value={status} onChange={setStatus} options={[{ value: '', label: 'Any status' }, { value: 'ACTIVE', label: 'Active' }, { value: 'SUSPENDED', label: 'Suspended' }]} />
        </Toolbar>
        <DataTable rows={data?.items} loading={loading} error={error} onRetry={reload} rowHref={(s) => `/admin/staff/${s.id}`}
          empty={<EmptyState icon={<UserCog className="size-7" aria-hidden />} title="No staff found" />}
          columns={[
            { key: 'name', header: 'Name', cell: (s: StaffMember) => <span><b>{s.fullName}</b>{s.mustChangePassword && <Badge tone="marigold" className="ml-2">Invite pending</Badge>}<span className="block text-xs text-ink-muted">{s.email}</span></span> },
            { key: 'roles', header: 'Roles', cell: (s: StaffMember) => <span className="flex flex-wrap gap-1">{s.roles.map((r) => <Badge key={r.role.id} tone={r.role.level === 'SUPER_ADMIN' ? 'coral' : r.role.level === 'ADMIN' ? 'blue' : 'neutral'}>{r.role.name}</Badge>)}</span> },
            { key: 'depts', header: 'Departments', hideOnMobile: true, cell: (s: StaffMember) => <span className="text-xs">{s.departmentMemberships.map((m) => `${m.department.name}${m.position === 'HEAD' ? ' (head)' : ''}`).join(', ') || '—'}</span> },
            { key: 'last', header: 'Last sign-in', hideOnMobile: true, cell: (s: StaffMember) => <span className="text-xs">{s.lastLoginAt ? formatDate(s.lastLoginAt, true) : 'Never'}</span> },
            { key: 'status', header: 'Status', cell: (s: StaffMember) => <StatusBadge status={s.status} /> },
          ]} />
        {data && <Pagination page={page} limit={25} total={data.total} onPage={setPage} />}
      </Card>
      {creating && <CreateStaffDialog open onClose={() => setCreating(false)} onCreated={() => { setCreating(false); void reload(); }} />}
    </Gate>
  );
}

export function StaffDetail({ id }: { id: string }) {
  const { can, me } = useAdmin();
  const catalog = useCatalog();
  const { data, error, loading, reload } = useFetch(() => adminService.staffMember(id), [id]);
  const roles = useFetch(() => adminService.roles());
  const [dialog, setDialog] = useState<null | 'grant' | 'role' | 'status'>(null);
  const { busy, run } = useAction();
  if (loading && !data) return <Skeleton className="h-96" />;
  if (error || !data) return <ErrorState message={error ?? 'Not found'} onRetry={reload} />;
  const u = data.user;
  const self = me?.user.id === u.id;
  const suspend = u.status === 'ACTIVE';
  const grantable = catalog.filter((p) => !p.systemOnly && p.key !== 'admin.access');

  return (
    <Gate any={['staff.read']}>
      <Link href="/admin/staff" className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-blue-700 hover:underline"><ArrowLeft className="size-4" aria-hidden />Staff</Link>
      <AdminHeader eyebrow={LEVEL_LABEL[data.level]} title={u.fullName} description={`${u.email} · ${u.phone}`}
        action={!self && can('staff.manage') && <Button variant={suspend ? 'dangerOutline' : 'primary'} onClick={() => setDialog('status')}>{suspend ? 'Suspend' : 'Reactivate'}</Button>} />
      {self && <p className="mb-6 flex items-center gap-2 rounded-xl bg-marigold-300/30 px-4 py-3 text-sm font-semibold text-[#7a5200]"><Lock className="size-4" aria-hidden />This is your own account. For security, another administrator must change your access.</p>}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="space-y-6">
          <SectionCard title="Account">
            <dl className="grid grid-cols-2 gap-5 p-5">
              <Detail label="Status"><StatusBadge status={u.status} /></Detail>
              <Detail label="Tier">{LEVEL_LABEL[data.level]}</Detail>
              <Detail label="Created">{formatDate(u.createdAt)}</Detail>
              <Detail label="Last sign-in">{u.lastLoginAt ? formatDate(u.lastLoginAt, true) : 'Never'}</Detail>
            </dl>
          </SectionCard>
          <SectionCard title="Roles" action={!self && can('roles.manage') && <Button size="sm" variant="secondary" onClick={() => setDialog('role')} leadingIcon={<Plus className="size-4" aria-hidden />}>Assign role</Button>}>
            <ul className="divide-y divide-line">
              {u.roles.map((r) => (
                <li key={r.role.id} className="flex items-center justify-between gap-3 px-5 py-3">
                  <span><b>{r.role.name}</b><span className="block text-xs text-ink-muted">{LEVEL_LABEL[r.role.level]} · since {formatDate(r.assignedAt)}</span></span>
                  {!self && can('roles.manage') && u.roles.length > 1 && <Button size="sm" variant="ghost" loading={busy === r.role.id} onClick={() => run(r.role.id, () => adminService.removeRole(id, r.role.id), 'Role removed.', reload)}>Remove</Button>}
                </li>
              ))}
            </ul>
          </SectionCard>
          <SectionCard title="Departments">
            <ul className="divide-y divide-line">
              {u.departmentMemberships.length === 0 && <li className="px-5 py-4 text-sm text-ink-muted">Not in any department.</li>}
              {u.departmentMemberships.map((m) => <li key={m.department.id}><Link href={`/admin/departments/${m.department.id}`} className="flex justify-between px-5 py-3 hover:bg-paper"><b>{m.department.name}</b><Badge tone={m.position === 'HEAD' ? 'blue' : 'neutral'}>{humanize(m.position)}</Badge></Link></li>)}
            </ul>
          </SectionCard>
          <SectionCard title="Direct grants" description="Permissions given to this person only." action={!self && can('permissions.manage') && <Button size="sm" variant="secondary" onClick={() => setDialog('grant')} leadingIcon={<KeyRound className="size-4" aria-hidden />}>Grant permission</Button>}>
            <ul className="divide-y divide-line">
              {!u.directPermissions?.length && <li className="px-5 py-4 text-sm text-ink-muted">None.</li>}
              {u.directPermissions?.map((g) => (
                <li key={g.id} className="flex items-start justify-between gap-3 px-5 py-3">
                  <span><span className="font-mono text-sm font-bold">{g.permission.key}</span><span className="block text-xs text-ink-muted">{g.reason} · by {g.grantedBy?.fullName ?? '—'}{g.expiresAt ? ` · expires ${formatDate(g.expiresAt, true)}` : ''}</span></span>
                  {!self && can('permissions.manage') && <Button size="sm" variant="ghost" loading={busy === g.id} onClick={() => run(g.id, () => adminService.revokePermission(id, g.permission.key), 'Permission revoked.', reload)}>Revoke</Button>}
                </li>
              ))}
            </ul>
          </SectionCard>
        </div>
        <SectionCard title="Effective permissions" description="Everything this person can do right now, and where each permission comes from.">
          <ul className="divide-y divide-line">
            {data.effectivePermissions.map((p) => {
              const def = catalog.find((c) => c.key === p.key);
              return (
                <li key={p.key} className="px-5 py-2.5">
                  <p className="flex items-center gap-1.5 font-mono text-[0.82rem] font-bold">{p.key}{def?.sensitive && <ShieldAlert className="size-3.5 text-coral-500" aria-label="Sensitive" />}</p>
                  <p className="text-xs text-ink-soft">{def?.description}</p>
                  <p className="mt-1 flex flex-wrap gap-1">{p.sources.map((s) => <span key={s} className="rounded bg-paper-deep px-1.5 text-[0.7rem] font-semibold text-ink-soft">{s}</span>)}</p>
                </li>
              );
            })}
          </ul>
        </SectionCard>
      </div>

      <ActionDialog open={dialog === 'grant'} onClose={() => setDialog(null)} title="Grant a permission" description="Conflicting combinations (for example verifying payments and approving refunds) are refused automatically."
        fields={[
          { name: 'permission', label: 'Permission', type: 'select', required: true, options: grantable.map((p) => ({ value: p.key, label: `${p.key} — ${p.description}` })) },
          { name: 'reason', label: 'Reason', type: 'textarea', required: true },
          { name: 'expiresAt', label: 'Expires', type: 'datetime-local', hint: 'Leave empty for no expiry.' },
        ]} submitLabel="Grant" onSubmit={async (v) => { await adminService.grantPermission(id, v as any); void reload(); }} />
      <ActionDialog open={dialog === 'role'} onClose={() => setDialog(null)} title="Assign a role"
        fields={[{ name: 'roleId', label: 'Role', type: 'select', required: true, options: (roles.data ?? []).filter((r) => r.level !== 'CUSTOMER' && !u.roles.some((x) => x.role.id === r.id)).map((r) => ({ value: r.id, label: `${r.name} · ${LEVEL_LABEL[r.level]}` })) }]}
        submitLabel="Assign" onSubmit={async (v) => { await adminService.assignRole(id, v.roleId); void reload(); }} />
      <ActionDialog open={dialog === 'status'} onClose={() => setDialog(null)} title={suspend ? `Suspend ${u.fullName}` : `Reactivate ${u.fullName}`} description={suspend ? 'They are signed out immediately and lose all access.' : undefined}
        fields={[{ name: 'reason', label: 'Reason', type: 'textarea', required: true }]} submitLabel={suspend ? 'Suspend' : 'Reactivate'} variant={suspend ? 'danger' : 'primary'}
        onSubmit={async (v) => { await adminService.staffStatus(id, suspend ? 'SUSPENDED' : 'ACTIVE', v.reason); void reload(); }} />
    </Gate>
  );
}

// ------------------------------------------------------------------ departments

export function DepartmentList() {
  const { can } = useAdmin();
  const { data, error, loading, reload } = useFetch(() => adminService.departments());
  const [creating, setCreating] = useState(false);
  return (
    <>
      <AdminHeader eyebrow="Administration" title="Departments" description="Members inherit their department’s permissions. Each department can only hold permissions from its own area."
        action={can('departments.manage') && <Button onClick={() => setCreating(true)} leadingIcon={<Plus className="size-4" aria-hidden />}>New department</Button>} />
      {loading && !data ? <Skeleton className="h-64" /> : error && !data ? <ErrorState message={error} onRetry={reload} /> : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {data?.map((d) => (
            <Link key={d.id} href={`/admin/departments/${d.id}`} className={cn('rounded-[1.1rem] border border-line bg-white p-5 transition-colors hover:border-blue-300', !d.isActive && 'opacity-60')}>
              <div className="flex items-start justify-between gap-3"><span className="grid size-10 place-items-center rounded-xl bg-blue-50 text-blue-600"><Building2 className="size-5" aria-hidden /></span>{!d.isActive && <Badge>Inactive</Badge>}</div>
              <h2 className="mt-3 text-lg font-bold">{d.name}</h2>
              <p className="mt-1 line-clamp-2 text-sm text-ink-soft">{d.description}</p>
              <p className="mt-4 text-xs font-semibold text-ink-muted">{d.memberCount} member{d.memberCount === 1 ? '' : 's'} · {d.permissions.length} permissions · {d.openTasks} open tasks</p>
              {!!d.heads?.length && <p className="mt-1 text-xs text-ink-muted">Head: {d.heads.map((h) => h.fullName).join(', ')}</p>}
            </Link>
          ))}
        </div>
      )}
      <ActionDialog open={creating} onClose={() => setCreating(false)} title="New department"
        fields={[{ name: 'key', label: 'Key', type: 'text', required: true, placeholder: 'LOGISTICS', hint: 'Capital letters, digits and underscores.' }, { name: 'name', label: 'Name', type: 'text', required: true }, { name: 'description', label: 'Description', type: 'textarea', required: true }]}
        submitLabel="Create" onSubmit={async (v) => { await adminService.createDepartment(v); void reload(); }} />
    </>
  );
}

export function DepartmentDetail({ id }: { id: string }) {
  const { can, me, isHeadOf } = useAdmin();
  const toast = useToast();
  const catalog = useCatalog();
  const { data: d, error, loading, reload } = useFetch(() => adminService.department(id), [id]);
  const staff = useFetch(() => adminService.assignable());
  const [editing, setEditing] = useState<string[] | null>(null);
  const [adding, setAdding] = useState(false);
  const [saving, setSaving] = useState(false);
  const { busy, run } = useAction();
  if (loading && !d) return <Skeleton className="h-96" />;
  if (error || !d) return <ErrorState message={error ?? 'Not found'} onRetry={reload} />;
  const manager = can('departments.manage');
  const head = isHeadOf(d.key);
  const memberIds = new Set(d.members?.map((m) => m.user.id));
  const isMember = me && memberIds.has(me.user.id);

  async function savePerms() {
    if (!editing) return;
    setSaving(true);
    try { await adminService.setDepartmentPermissions(id, editing); toast.success('Department permissions saved.'); setEditing(null); void reload(); }
    catch (e) { if (!(e instanceof ApiError && e.code === 'REAUTH_REQUIRED')) toast.error(errorMessage(e)); } finally { setSaving(false); }
  }

  return (
    <>
      <Link href="/admin/departments" className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-blue-700 hover:underline"><ArrowLeft className="size-4" aria-hidden />Departments</Link>
      <AdminHeader eyebrow={d.key} title={d.name} description={d.description} action={(manager || head) && <Button onClick={() => setAdding(true)} leadingIcon={<UserPlus className="size-4" aria-hidden />}>Add member</Button>} />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <SectionCard title="Members" description={head && !manager ? 'As head you can add and remove ordinary members.' : undefined}>
          <ul className="divide-y divide-line">
            {!d.members?.length && <li className="px-5 py-4 text-sm text-ink-muted">No members yet.</li>}
            {d.members?.map((m) => {
              const self = m.user.id === me?.user.id;
              return (
                <li key={m.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                  <Link href={`/admin/staff/${m.user.id}`} className="min-w-0"><b className="hover:underline">{m.user.fullName}</b>{self && <span className="text-xs text-ink-muted"> (you)</span>}<span className="block text-xs text-ink-muted">{m.user.email}</span></Link>
                  <div className="flex items-center gap-2">
                    {manager && !self ? (
                      <select aria-label={`Position of ${m.user.fullName}`} value={m.position} onChange={(e) => run(m.id, () => adminService.updateMember(id, m.user.id, e.target.value as 'HEAD' | 'MEMBER'), 'Position updated.', reload)} className="h-8 rounded-lg border border-line-strong px-2 text-sm">
                        <option value="MEMBER">Member</option><option value="HEAD">Head</option>
                      </select>
                    ) : <Badge tone={m.position === 'HEAD' ? 'blue' : 'neutral'}>{humanize(m.position)}</Badge>}
                    {!self && (manager || (head && m.position === 'MEMBER')) && <button type="button" aria-label={`Remove ${m.user.fullName}`} onClick={() => run(`rm${m.id}`, () => adminService.removeMember(id, m.user.id), 'Member removed.', reload)} disabled={busy === `rm${m.id}`} className="grid size-8 place-items-center rounded-lg text-ink-muted hover:bg-coral-50 hover:text-coral-700"><Trash2 className="size-4" aria-hidden /></button>}
                  </div>
                </li>
              );
            })}
          </ul>
        </SectionCard>
        <SectionCard title="Department permissions" description="Every member receives these."
          action={can('permissions.manage') && !isMember && (editing ? <div className="flex gap-2"><Button size="sm" variant="secondary" onClick={() => setEditing(null)}>Cancel</Button><Button size="sm" onClick={savePerms} loading={saving}>Save</Button></div> : <Button size="sm" variant="secondary" onClick={() => setEditing(d.permissions)}>Edit</Button>)}>
          <div className="p-5">
            {editing ? <PermissionPicker catalog={catalog} value={editing} onChange={setEditing} allowed={d.allowedPermissions} /> : (
              <ul className="space-y-2">
                {d.permissions.map((k) => { const def = catalog.find((c) => c.key === k); return <li key={k} className="text-sm"><span className="font-mono text-[0.82rem] font-bold">{k}</span><span className="block text-xs text-ink-soft">{def?.description}</span></li>; })}
                {!d.permissions.length && <li className="text-sm text-ink-muted">No permissions.</li>}
              </ul>
            )}
            {isMember && can('permissions.manage') && <p className="mt-4 text-xs text-ink-muted">You belong to this department, so another administrator must change its permissions.</p>}
          </div>
        </SectionCard>
      </div>
      <ActionDialog open={adding} onClose={() => setAdding(false)} title={`Add a member to ${d.name}`} description={!manager ? 'Heads can add staff-level colleagues as ordinary members.' : 'Super admins oversee departments and cannot be members.'}
        fields={[
          { name: 'userId', label: 'Staff member', type: 'select', required: true, options: (staff.data ?? []).filter((s) => !memberIds.has(s.id) && s.id !== me?.user.id).map((s) => ({ value: s.id, label: `${s.fullName} · ${s.email}` })) },
          ...(manager ? [{ name: 'position', label: 'Position', type: 'select' as const, defaultValue: 'MEMBER', options: [{ value: 'MEMBER', label: 'Member' }, { value: 'HEAD', label: 'Head' }] }] : []),
        ]}
        submitLabel="Add member" onSubmit={async (v) => { await adminService.addMember(id, v.userId, v.position ?? 'MEMBER'); void reload(); }} />
    </>
  );
}

// ------------------------------------------------------------------ roles

function RoleEditor({ role, catalog, onClose, onSaved }: { role: RoleRow | null; catalog: PermissionDef[]; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [name, setName] = useState(role?.name ?? '');
  const [description, setDescription] = useState(role?.description ?? '');
  const [level, setLevel] = useState<'STAFF' | 'ADMIN'>((role?.level as 'STAFF' | 'ADMIN') ?? 'STAFF');
  const [perms, setPerms] = useState<string[]>(role?.permissions.filter((p) => p !== 'admin.access') ?? []);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function save() {
    setBusy(true); setErr(null);
    try {
      if (role) await adminService.updateRole(role.id, { description, permissions: perms });
      else await adminService.createRole({ name, description, level, permissions: perms });
      toast.success(role ? 'Role updated.' : 'Role created.');
      onSaved();
    } catch (e) { if (!(e instanceof ApiError && e.code === 'REAUTH_REQUIRED')) setErr(errorMessage(e)); } finally { setBusy(false); }
  }
  return (
    <Dialog open onClose={onClose} title={role ? `Edit ${role.name}` : 'New custom role'} size="xl">
      <div className="space-y-4">
        {err && <FormAlert>{err}</FormAlert>}
        <div className="grid gap-4 sm:grid-cols-[1fr_12rem]">
          <Field label="Name" value={name} onChange={(e) => setName(e.target.value.toUpperCase())} disabled={!!role} placeholder="PAYMENT_REVIEWER" />
          <SelectField label="Tier" value={level} onChange={(e) => setLevel(e.target.value as 'STAFF' | 'ADMIN')} disabled={!!role} options={[{ value: 'STAFF', label: 'Staff' }, { value: 'ADMIN', label: 'Admin' }]} />
        </div>
        <TextareaField label="Description" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
        <PermissionPicker catalog={catalog} value={perms} onChange={setPerms} />
        <div className="flex justify-end gap-2"><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={save} loading={busy}>Save role</Button></div>
      </div>
    </Dialog>
  );
}

export function RolesView() {
  const { can } = useAdmin();
  const catalog = useCatalog();
  const { data, error, loading, reload } = useFetch(() => adminService.roles());
  const [editing, setEditing] = useState<RoleRow | 'new' | null>(null);
  const { busy, run } = useAction();
  return (
    <Gate any={['staff.read']}>
      <AdminHeader eyebrow="Administration" title="Roles & permissions" description="System roles are fixed. Custom roles bundle operational permissions; governance permissions stay with super admins."
        action={can('roles.manage') && <Button onClick={() => setEditing('new')} leadingIcon={<Plus className="size-4" aria-hidden />}>New custom role</Button>} />
      {loading && !data ? <Skeleton className="h-64" /> : error && !data ? <ErrorState message={error} onRetry={reload} /> : (
        <div className="grid gap-4 lg:grid-cols-2">
          {data?.filter((r) => r.level !== 'CUSTOMER').map((r) => (
            <Card key={r.id} className="p-5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div><h2 className="font-mono text-base font-bold">{r.name}</h2><p className="text-xs text-ink-muted">{LEVEL_LABEL[r.level]} tier · {r.userCount} holder{r.userCount === 1 ? '' : 's'} · {r.isSystem ? 'System role' : 'Custom role'}</p></div>
                {!r.isSystem && can('roles.manage') && (
                  <div className="flex gap-1">
                    <Button size="sm" variant="secondary" onClick={() => setEditing(r)}>Edit</Button>
                    {r.userCount === 0 && <Button size="sm" variant="ghost" loading={busy === r.id} onClick={() => run(r.id, () => adminService.deleteRole(r.id), 'Role deleted.', reload)}>Delete</Button>}
                  </div>
                )}
              </div>
              <p className="mt-2 text-sm text-ink-soft">{r.description}</p>
              <p className="mt-3 flex flex-wrap gap-1">{r.permissions.map((p) => <span key={p} className="rounded bg-paper-deep px-1.5 py-0.5 font-mono text-[0.7rem] font-semibold text-ink-soft">{p}</span>)}</p>
            </Card>
          ))}
        </div>
      )}
      <Card className="mt-8">
        <div className="border-b border-line px-5 py-4"><h2 className="text-base font-bold">Permission catalogue</h2><p className="text-sm text-ink-soft">Marked permissions are sensitive and require a fresh password confirmation to change.</p></div>
        <DataTable rows={catalog.map((p) => ({ ...p, id: p.key }))} empty={<EmptyState icon={<KeyRound className="size-7" aria-hidden />} title="Loading" />}
          columns={[
            { key: 'k', header: 'Permission', cell: (p) => <span className="font-mono text-[0.82rem] font-bold">{p.key}</span> },
            { key: 'd', header: 'Area', cell: (p) => DOMAIN_LABEL[p.domain] ?? p.domain },
            { key: 'x', header: 'What it allows', cell: (p) => <span className="text-ink-soft">{p.description}</span> },
            { key: 'f', header: '', cell: (p) => <span className="flex gap-1">{p.sensitive && <Badge tone="coral">Sensitive</Badge>}{p.systemOnly && <Badge tone="blue">Super admin only</Badge>}</span> },
          ]} />
      </Card>
      {editing && <RoleEditor role={editing === 'new' ? null : editing} catalog={catalog} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); void reload(); }} />}
    </Gate>
  );
}
