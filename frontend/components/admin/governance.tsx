'use client';

import { ArrowLeft, Ban, Building2, KeyRound, Lock, Pencil, Plus, ShieldAlert, Trash2, UserCog, UserPlus, Users } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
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
import { withDependents, withRequirements } from '@/lib/permission-links';
import { adminService } from '@/services/admin';
import type { DepartmentRow, PermissionDef, RoleRow, StaffDetailData, StaffMember } from '@/types/admin';
import { ActionDialog, AdminHeader, DataTable, Gate, SearchBox, SectionCard, Toolbar, useAction } from './ui';

const DOMAIN_LABEL: Record<string, string> = { system: 'Governance', operations: 'Approvals & tasks', auctions: 'Auctions', registration: 'Customers & registration', finance: 'Finance', refunds: 'Refunds', support: 'Support', reports: 'Reports' };

function useCatalog() {
  const { data } = useFetch(() => adminService.catalog());
  return data?.permissions ?? [];
}

const describePerm = (catalog: PermissionDef[], key: string) => catalog.find((c) => c.key === key)?.description;

/**
 * Grouped checklist of every grantable permission, from any area. Permissions outside the signed-in
 * person's authority are shown but locked (the API refuses them anyway).
 */
function PermissionPicker({ catalog, value, onChange }: { catalog: PermissionDef[]; value: string[]; onChange: (v: string[]) => void }) {
  const groups = useMemo(() => {
    const g: Record<string, PermissionDef[]> = {};
    for (const p of catalog) if (!p.systemOnly && p.key !== 'admin.access') (g[p.domain] ??= []).push(p);
    return g;
  }, [catalog]);
  // Ticking a permission also ticks what it needs; unticking one also unticks what depends on it.
  const toggle = (k: string) => {
    if (value.includes(k)) {
      const drop = new Set(withDependents(catalog, [k]));
      onChange(value.filter((x) => !drop.has(x)));
    } else onChange([...new Set([...value, ...withRequirements(catalog, [k])])]);
  };
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {Object.entries(groups).map(([domain, perms]) => (
        <fieldset key={domain} className="rounded-xl border border-line p-3">
          <legend className="px-1 text-xs font-bold uppercase tracking-wide text-ink-muted">{DOMAIN_LABEL[domain] ?? domain}</legend>
          <ul className="space-y-1.5">
            {perms.map((p) => {
              const locked = p.delegable === false;
              return (
                <li key={p.key}>
                  <label className={cn('flex items-start gap-2.5 rounded-lg px-1.5 py-1 text-sm', locked ? 'cursor-not-allowed opacity-60' : 'cursor-pointer hover:bg-paper')}>
                    <input type="checkbox" className="mt-0.5 size-4 accent-blue-600" checked={value.includes(p.key)} disabled={locked} onChange={() => toggle(p.key)} />
                    <span>
                      <span className="font-mono text-[0.8rem] font-semibold">{p.key}</span>
                      {p.sensitive && <ShieldAlert className="ml-1 inline size-3.5 text-coral-500" aria-label="Sensitive" />}
                      {locked && <Lock className="ml-1 inline size-3.5 text-ink-muted" aria-label="Only a super admin can change this" />}
                      <span className="block text-xs text-ink-soft">{p.description}</span>
                      {!!p.requires?.length && <span className="block text-[0.7rem] text-ink-muted">Also gives: {withRequirements(catalog, [p.key]).filter((x) => x !== p.key).join(', ')}</span>}
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        </fieldset>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ staff

function CreateStaffDialog({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: () => void }) {
  const toast = useToast();
  const { me, can } = useAdmin();
  const catalog = useCatalog();
  const roles = useFetch(() => adminService.roles());
  const departments = useFetch(() => adminService.departments());
  const [f, setF] = useState({ fullName: '', email: '', phone: '', temporaryPassword: '', roleId: '', departmentId: '', position: 'MEMBER' });
  const [perms, setPerms] = useState<string[]>([]);
  const [showPerms, setShowPerms] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((s) => ({ ...s, [k]: e.target.value }));
  // Only super admins appoint administrators; everyone else creates staff-tier accounts.
  const roleOptions = (roles.data ?? []).filter((r) => r.level !== 'CUSTOMER' && (me?.level === 'SUPER_ADMIN' || r.level === 'STAFF'));
  const chosenRole = roleOptions.find((r) => r.id === f.roleId);
  async function submit() {
    setBusy(true); setErrors({}); setFormError(null);
    try {
      await adminService.createStaff({
        fullName: f.fullName, email: f.email, phone: normalizePhone(f.phone), temporaryPassword: f.temporaryPassword, roleId: f.roleId,
        departments: f.departmentId ? [{ departmentId: f.departmentId, position: f.position }] : [],
        permissions: perms,
      });
      toast.success('Staff account created. Share the temporary password securely.');
      onCreated();
    } catch (e) {
      if (e instanceof ApiError && e.fieldErrors) setErrors(Object.fromEntries(Object.entries(e.fieldErrors).map(([k, v]) => [k, v[0]])));
      setFormError(errorMessage(e));
    } finally { setBusy(false); }
  }
  return (
    <Dialog open={open} onClose={onClose} title="Add a staff member" size="xl" description="They must set their own password at first sign-in. Staff accounts can never bid.">
      <div className="space-y-4">
        {formError && <FormAlert>{formError}</FormAlert>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Full name" value={f.fullName} onChange={set('fullName')} error={errors.fullName} />
          <Field label="Work email" type="email" value={f.email} onChange={set('email')} error={errors.email} />
          <Field label="Phone" inputMode="tel" value={f.phone} onChange={set('phone')} error={errors.phone} />
          <Field label="Temporary password" type="text" value={f.temporaryPassword} onChange={set('temporaryPassword')} error={errors.temporaryPassword} hint="At least 10 characters with a letter and a number." autoComplete="off" />
          <SelectField label="Role" value={f.roleId} onChange={set('roleId')} placeholder="Choose a role" error={errors.roleId} options={roleOptions.map((r) => ({ value: r.id, label: `${r.name} · ${LEVEL_LABEL[r.level]}` }))} />
          {chosenRole?.level !== 'SUPER_ADMIN' && (
            <div className="grid grid-cols-[minmax(0,1fr)_8rem] gap-2">
              <SelectField label="Department" optional value={f.departmentId} onChange={set('departmentId')} placeholder="None" hint="They inherit its permissions." options={(departments.data ?? []).filter((d) => d.isActive).map((d) => ({ value: d.id, label: d.name }))} />
              <SelectField label="Position" value={f.position} onChange={set('position')} disabled={!f.departmentId} options={[{ value: 'MEMBER', label: 'Member' }, { value: 'HEAD', label: 'Head' }]} />
            </div>
          )}
        </div>
        {can('permissions.manage') && (
          <div className="rounded-xl border border-line">
            <button type="button" onClick={() => setShowPerms((v) => !v)} className="flex w-full items-center justify-between px-4 py-3 text-left text-sm font-semibold">
              <span>Individual permissions <span className="font-normal text-ink-muted">({perms.length} selected, on top of the role and department)</span></span>
              <span className="text-blue-700">{showPerms ? 'Hide' : 'Choose'}</span>
            </button>
            {showPerms && <div className="border-t border-line p-4"><PermissionPicker catalog={catalog} value={perms} onChange={setPerms} /></div>}
          </div>
        )}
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
      <AdminHeader eyebrow="Administration" title="Staff" description="Everyone with access to the admin workspace: their tier, departments and roles."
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

/** Choose a staff member's departments in one step. Individual grants and denials are not touched. */
function StaffDepartmentsDialog({ data, onClose, onSaved }: { data: StaffDetailData; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const departments = useFetch(() => adminService.departments());
  const [chosen, setChosen] = useState<Record<string, 'HEAD' | 'MEMBER'>>(() => Object.fromEntries(data.user.departmentMemberships.map((m) => [m.department.id, m.position])));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const toggle = (id: string) => setChosen((c) => { const n = { ...c }; if (n[id]) delete n[id]; else n[id] = 'MEMBER'; return n; });
  async function save() {
    setBusy(true); setErr(null);
    try {
      await adminService.setStaffDepartments(data.user.id, Object.entries(chosen).map(([departmentId, position]) => ({ departmentId, position })));
      toast.success('Departments updated. Individual permissions were kept.');
      onSaved();
    } catch (e) { if (!(e instanceof ApiError && e.code === 'REAUTH_REQUIRED')) setErr(errorMessage(e)); } finally { setBusy(false); }
  }
  const rows = (departments.data ?? []).filter((d) => d.isActive || chosen[d.id]);
  return (
    <Dialog open onClose={onClose} title={`Departments of ${data.user.fullName}`} size="lg" description="They inherit the permissions of every department they belong to. Individual grants and denials stay as they are.">
      <div className="space-y-4">
        {err && <FormAlert>{err}</FormAlert>}
        {departments.loading && !departments.data ? <Skeleton className="h-40" /> : (
          <ul className="divide-y divide-line rounded-xl border border-line">
            {rows.length === 0 && <li className="px-4 py-3 text-sm text-ink-muted">No departments yet.</li>}
            {rows.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
                <label className="flex min-w-0 cursor-pointer items-start gap-2.5 text-sm">
                  <input type="checkbox" className="mt-0.5 size-4 accent-blue-600" checked={!!chosen[d.id]} onChange={() => toggle(d.id)} />
                  <span><b>{d.name}</b><span className="block text-xs text-ink-muted">{d.permissions.length} permission{d.permissions.length === 1 ? '' : 's'}{!d.isActive && ' · inactive'}</span></span>
                </label>
                {chosen[d.id] && (
                  <select aria-label={`Position in ${d.name}`} value={chosen[d.id]} onChange={(e) => setChosen((c) => ({ ...c, [d.id]: e.target.value as 'HEAD' | 'MEMBER' }))} className="h-8 rounded-lg border border-line-strong px-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-4 focus:ring-blue-500/15">
                    <option value="MEMBER">Member</option><option value="HEAD">Head</option>
                  </select>
                )}
              </li>
            ))}
          </ul>
        )}
        <div className="flex justify-end gap-2"><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={save} loading={busy}>Save departments</Button></div>
      </div>
    </Dialog>
  );
}

export function StaffDetail({ id }: { id: string }) {
  const { can, me } = useAdmin();
  const toast = useToast();
  const catalog = useCatalog();
  const { data, error, loading, reload } = useFetch(() => adminService.staffMember(id), [id]);
  const roles = useFetch(() => adminService.roles());
  const [dialog, setDialog] = useState<null | 'grant' | 'deny' | 'role' | 'status' | 'password' | 'departments'>(null);
  const { busy, run } = useAction();
  if (loading && !data) return <Skeleton className="h-96" />;
  if (error || !data) return <ErrorState message={error ?? 'Not found'} onRetry={reload} />;
  const u = data.user;
  const self = me?.user.id === u.id;
  const manageable = data.canManage;
  const suspend = u.status === 'ACTIVE';
  const grants = u.directPermissions?.filter((g) => g.effect !== 'DENY') ?? [];
  const denials = u.directPermissions?.filter((g) => g.effect === 'DENY') ?? [];
  const delegable = catalog.filter((p) => p.delegable);
  const canPerms = manageable && can('permissions.manage');
  const canDepts = manageable && can('departments.manage') && data.level !== 'SUPER_ADMIN';
  const overrideRow = (g: NonNullable<StaffMember['directPermissions']>[number]) => (
    <li key={g.id} className="flex items-start justify-between gap-3 px-5 py-3">
      <span>
        <span className="flex items-center gap-1.5 font-mono text-sm font-bold">{g.permission.key}{g.effect === 'DENY' && <Badge tone="coral">Denied</Badge>}</span>
        <span className="block text-xs text-ink-soft">{describePerm(catalog, g.permission.key)}</span>
        <span className="block text-xs text-ink-muted">{g.reason} · by {g.grantedBy?.fullName ?? '—'}{g.expiresAt ? ` · until ${formatDate(g.expiresAt, true)}` : ''}</span>
      </span>
      {canPerms && delegable.some((p) => p.key === g.permission.key) && (
        <Button size="sm" variant="ghost" loading={busy === g.id} onClick={() => run(g.id, async () => { const r = await adminService.revokePermission(id, g.permission.key); if (r?.alsoRevoked?.length) toast.success(`Also removed: ${r.alsoRevoked.join(', ')}`); }, g.effect === 'DENY' ? 'Denial lifted.' : 'Permission removed.', reload)}>{g.effect === 'DENY' ? 'Lift' : 'Remove'}</Button>
      )}
    </li>
  );

  return (
    <Gate any={['staff.read']}>
      <Link href="/admin/staff" className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-blue-700 hover:underline"><ArrowLeft className="size-4" aria-hidden />Staff</Link>
      <AdminHeader eyebrow={LEVEL_LABEL[data.level]} title={u.fullName} description={`${u.email} · ${u.phone}`}
        action={!self && manageable && can('staff.manage') && (
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => setDialog('password')} leadingIcon={<KeyRound className="size-4" aria-hidden />}>Reset password</Button>
            <Button variant={suspend ? 'dangerOutline' : 'primary'} onClick={() => setDialog('status')}>{suspend ? 'Suspend' : 'Reactivate'}</Button>
          </div>
        )} />
      {self && <p className="mb-6 flex items-center gap-2 rounded-xl bg-marigold-300/30 px-4 py-3 text-sm font-semibold text-[#7a5200]"><Lock className="size-4" aria-hidden />This is your own account. For security, another administrator must change your access.</p>}
      {!self && !manageable && <p className="mb-6 flex items-center gap-2 rounded-xl bg-paper-deep px-4 py-3 text-sm font-semibold text-ink-soft"><Lock className="size-4" aria-hidden />This person is at or above your tier, so only someone senior to them can change their access.</p>}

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
          <SectionCard title="Roles" action={manageable && can('roles.manage') && <Button size="sm" variant="secondary" onClick={() => setDialog('role')} leadingIcon={<Plus className="size-4" aria-hidden />}>Assign role</Button>}>
            <ul className="divide-y divide-line">
              {u.roles.map((r) => (
                <li key={r.role.id} className="flex items-center justify-between gap-3 px-5 py-3">
                  <span><b>{r.role.name}</b><span className="block text-xs text-ink-muted">{LEVEL_LABEL[r.role.level]} · since {formatDate(r.assignedAt)}</span></span>
                  {manageable && can('roles.manage') && u.roles.length > 1 && <Button size="sm" variant="ghost" loading={busy === r.role.id} onClick={() => run(r.role.id, () => adminService.removeRole(id, r.role.id), 'Role removed.', reload)}>Remove</Button>}
                </li>
              ))}
            </ul>
          </SectionCard>
          <SectionCard title="Departments" description="Organisational groups. Members inherit each department’s permissions."
            action={canDepts && <Button size="sm" variant="secondary" onClick={() => setDialog('departments')} leadingIcon={<Users className="size-4" aria-hidden />}>Change</Button>}>
            <ul className="divide-y divide-line">
              {u.departmentMemberships.length === 0 && <li className="px-5 py-4 text-sm text-ink-muted">Not in any department. They have only their role and individual permissions.</li>}
              {u.departmentMemberships.map((m) => <li key={m.department.id}><Link href={`/admin/departments/${m.department.id}`} className="flex justify-between px-5 py-3 hover:bg-paper"><b>{m.department.name}</b><Badge tone={m.position === 'HEAD' ? 'blue' : 'neutral'}>{humanize(m.position)}</Badge></Link></li>)}
            </ul>
          </SectionCard>
          <SectionCard title="Individual permissions" description="Extra permissions for this person, and permissions taken away from them whatever their role or department says."
            action={canPerms && (
              <div className="flex gap-2">
                <Button size="sm" variant="secondary" onClick={() => setDialog('grant')} leadingIcon={<KeyRound className="size-4" aria-hidden />}>Grant</Button>
                <Button size="sm" variant="ghost" onClick={() => setDialog('deny')} leadingIcon={<Ban className="size-4" aria-hidden />}>Deny</Button>
              </div>
            )}>
            <ul className="divide-y divide-line">
              {!grants.length && !denials.length && <li className="px-5 py-4 text-sm text-ink-muted">None.</li>}
              {grants.map(overrideRow)}
              {denials.map(overrideRow)}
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
            {data.deniedPermissions.map((p) => (
              <li key={`deny-${p.key}`} className="bg-coral-50/60 px-5 py-2.5">
                <p className="flex items-center gap-1.5 font-mono text-[0.82rem] font-bold text-coral-700 line-through decoration-1">{p.key}</p>
                <p className="text-xs text-ink-soft">Denied for this person{p.overrides.length ? `, overriding ${p.overrides.join(', ')}` : ''}.</p>
              </li>
            ))}
          </ul>
        </SectionCard>
      </div>

      {dialog === 'grant' && (
        <ActionDialog open onClose={() => setDialog(null)} title="Grant a permission" description="Adds to what their role and departments give. Anything the permission needs to work is granted with it."
          fields={[
            { name: 'permission', label: 'Permission', type: 'select', required: true, options: delegable.filter((p) => !data.effectivePermissions.some((e) => e.key === p.key)).map((p) => ({ value: p.key, label: `${p.key} — ${p.description}` })) },
            { name: 'reason', label: 'Reason', type: 'textarea', required: true },
            { name: 'expiresAt', label: 'Expires', type: 'datetime-local', hint: 'Leave empty for no expiry.' },
          ]} submitLabel="Grant" onSubmit={async (v) => {
            const r = await adminService.grantPermission(id, { ...(v as any), effect: 'ALLOW' });
            toast.success(r.alsoGranted?.length ? `Granted, together with ${r.alsoGranted.join(', ')}.` : 'Permission granted.');
            void reload();
          }} />
      )}
      {dialog === 'deny' && (
        <ActionDialog open onClose={() => setDialog(null)} title="Deny a permission" description="Takes a permission away from this person only, even when their role or a department gives it, along with anything that depends on it. Colleagues are not affected."
          fields={[
            { name: 'permission', label: 'Permission', type: 'select', required: true, options: delegable.filter((p) => data.effectivePermissions.some((e) => e.key === p.key)).map((p) => ({ value: p.key, label: `${p.key} — ${p.description}` })) },
            { name: 'reason', label: 'Reason', type: 'textarea', required: true },
            { name: 'expiresAt', label: 'Until', type: 'datetime-local', hint: 'Leave empty to deny until lifted.' },
          ]} submitLabel="Deny" variant="danger" onSubmit={async (v) => { await adminService.grantPermission(id, { ...(v as any), effect: 'DENY' }); void reload(); }} />
      )}
      {dialog === 'departments' && <StaffDepartmentsDialog data={data} onClose={() => setDialog(null)} onSaved={() => { setDialog(null); void reload(); }} />}
      <ActionDialog open={dialog === 'role'} onClose={() => setDialog(null)} title="Assign a role"
        fields={[{ name: 'roleId', label: 'Role', type: 'select', required: true, options: (roles.data ?? []).filter((r) => r.level !== 'CUSTOMER' && !u.roles.some((x) => x.role.id === r.id)).map((r) => ({ value: r.id, label: `${r.name} · ${LEVEL_LABEL[r.level]}` })) }]}
        submitLabel="Assign" onSubmit={async (v) => { await adminService.assignRole(id, v.roleId); void reload(); }} />
      <ActionDialog open={dialog === 'password'} onClose={() => setDialog(null)} title={`Reset password for ${u.fullName}`}
        description="They are signed out everywhere and must choose their own password at the next sign-in. Make sure the request really came from them."
        fields={[
          { name: 'temporaryPassword', label: 'Temporary password', type: 'text', required: true, hint: 'At least 10 characters with a letter and a number. Share it privately.' },
          { name: 'reason', label: 'Reason', type: 'textarea', required: true },
        ]} submitLabel="Reset password"
        onSubmit={async (v) => { await adminService.resetStaffPassword(id, v.temporaryPassword, v.reason); toast.success('Password reset. Share the temporary password privately.'); void reload(); }} />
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
      <AdminHeader eyebrow="Administration" title="Departments" description="Organisational groups. Members inherit a department’s permissions, which can come from any area; departments never limit what else a person is allowed to do."
        action={can('departments.manage') && <Button onClick={() => setCreating(true)} leadingIcon={<Plus className="size-4" aria-hidden />}>New department</Button>} />
      {loading && !data ? <Skeleton className="h-64" /> : error && !data ? <ErrorState message={error} onRetry={reload} /> : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {data?.length === 0 && <EmptyState icon={<Building2 className="size-7" aria-hidden />} title="No departments yet" />}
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
  const { can, me } = useAdmin();
  const toast = useToast();
  const router = useRouter();
  const catalog = useCatalog();
  const { data: d, error, loading, reload } = useFetch(() => adminService.department(id), [id]);
  const staff = useFetch(() => adminService.assignable());
  const [editing, setEditing] = useState<string[] | null>(null);
  const [dialog, setDialog] = useState<null | 'add' | 'edit' | 'delete'>(null);
  const [saving, setSaving] = useState(false);
  const { busy, run } = useAction();
  if (loading && !d) return <Skeleton className="h-96" />;
  if (error || !d) return <ErrorState message={error ?? 'Not found'} onRetry={reload} />;
  const manager = can('departments.manage');
  const memberIds = new Set(d.members?.map((m) => m.user.id));
  const isMember = !!me && memberIds.has(me.user.id);

  async function savePerms() {
    if (!editing) return;
    setSaving(true);
    try { await adminService.setDepartmentPermissions(id, editing); toast.success('Department permissions saved. Every member has them now.'); setEditing(null); void reload(); }
    catch (e) { if (!(e instanceof ApiError && e.code === 'REAUTH_REQUIRED')) toast.error(errorMessage(e)); } finally { setSaving(false); }
  }

  return (
    <>
      <Link href="/admin/departments" className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-blue-700 hover:underline"><ArrowLeft className="size-4" aria-hidden />Departments</Link>
      <AdminHeader eyebrow={d.key} title={d.name} description={d.description}
        action={manager && !isMember && (
          <div className="flex flex-wrap gap-2">
            {d.isActive && <Button onClick={() => setDialog('add')} leadingIcon={<UserPlus className="size-4" aria-hidden />}>Add member</Button>}
            <Button variant="secondary" onClick={() => setDialog('edit')} leadingIcon={<Pencil className="size-4" aria-hidden />}>Edit</Button>
            <Button variant="dangerOutline" onClick={() => setDialog('delete')} leadingIcon={<Trash2 className="size-4" aria-hidden />}>Delete</Button>
          </div>
        )} />
      {!d.isActive && <p className="mb-6 rounded-xl bg-paper-deep px-4 py-3 text-sm font-semibold text-ink-soft">This department is inactive: its members do not receive its permissions.</p>}
      {isMember && (manager || can('permissions.manage')) && <p className="mb-6 flex items-center gap-2 rounded-xl bg-marigold-300/30 px-4 py-3 text-sm font-semibold text-[#7a5200]"><Lock className="size-4" aria-hidden />You belong to this department, so another administrator must change it.</p>}
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <SectionCard title="Members" description="Positions are labels only: a head has no extra permissions.">
          <ul className="divide-y divide-line">
            {!d.members?.length && <li className="px-5 py-4 text-sm text-ink-muted">No members yet.</li>}
            {d.members?.map((m) => {
              const self = m.user.id === me?.user.id;
              return (
                <li key={m.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                  <Link href={`/admin/staff/${m.user.id}`} className="min-w-0"><b className="hover:underline">{m.user.fullName}</b>{self && <span className="text-xs text-ink-muted"> (you)</span>}<span className="block text-xs text-ink-muted">{m.user.email}</span></Link>
                  <div className="flex items-center gap-2">
                    {manager && !self ? (
                      <select aria-label={`Position of ${m.user.fullName}`} value={m.position} onChange={(e) => run(m.id, () => adminService.updateMember(id, m.user.id, e.target.value as 'HEAD' | 'MEMBER'), 'Position updated.', reload)} className="h-8 rounded-lg border border-line-strong px-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-4 focus:ring-blue-500/15">
                        <option value="MEMBER">Member</option><option value="HEAD">Head</option>
                      </select>
                    ) : <Badge tone={m.position === 'HEAD' ? 'blue' : 'neutral'}>{humanize(m.position)}</Badge>}
                    {manager && !self && <button type="button" aria-label={`Remove ${m.user.fullName}`} onClick={() => run(`rm${m.id}`, () => adminService.removeMember(id, m.user.id), 'Member removed. Their individual permissions were kept.', reload)} disabled={busy === `rm${m.id}`} className="grid size-8 place-items-center rounded-lg text-ink-muted hover:bg-coral-50 hover:text-coral-700"><Trash2 className="size-4" aria-hidden /></button>}
                  </div>
                </li>
              );
            })}
          </ul>
        </SectionCard>
        <SectionCard title="Department permissions" description="Every member receives these. Choose any combination, from any area."
          action={can('permissions.manage') && !isMember && (editing ? <div className="flex gap-2"><Button size="sm" variant="secondary" onClick={() => setEditing(null)}>Cancel</Button><Button size="sm" onClick={savePerms} loading={saving}>Save</Button></div> : <Button size="sm" variant="secondary" onClick={() => setEditing(d.permissions)}>Edit</Button>)}>
          <div className="p-5">
            {editing ? <PermissionPicker catalog={catalog} value={editing} onChange={setEditing} /> : (
              <ul className="space-y-2">
                {d.permissions.map((k) => <li key={k} className="text-sm"><span className="font-mono text-[0.82rem] font-bold">{k}</span><span className="block text-xs text-ink-soft">{describePerm(catalog, k)}</span></li>)}
                {!d.permissions.length && <li className="text-sm text-ink-muted">No permissions.</li>}
              </ul>
            )}
          </div>
        </SectionCard>
      </div>
      {dialog === 'add' && (
        <ActionDialog open onClose={() => setDialog(null)} title={`Add a member to ${d.name}`} description="They receive this department’s permissions straight away. Super admins oversee departments and cannot be members."
          fields={[
            { name: 'userId', label: 'Staff member', type: 'select', required: true, options: (staff.data ?? []).filter((s) => !memberIds.has(s.id) && s.id !== me?.user.id).map((s) => ({ value: s.id, label: `${s.fullName} · ${s.email}` })) },
            { name: 'position', label: 'Position', type: 'select', defaultValue: 'MEMBER', options: [{ value: 'MEMBER', label: 'Member' }, { value: 'HEAD', label: 'Head' }] },
          ]}
          submitLabel="Add member" onSubmit={async (v) => { await adminService.addMember(id, v.userId, v.position ?? 'MEMBER'); void reload(); }} />
      )}
      {dialog === 'edit' && <EditDepartmentDialog d={d} onClose={() => setDialog(null)} onSaved={() => { setDialog(null); void reload(); }} />}
      {dialog === 'delete' && (
        <ActionDialog open onClose={() => setDialog(null)} title={`Delete ${d.name}?`} variant="danger" submitLabel="Delete department"
          description={`Its ${d.members?.length ?? 0} member(s) lose the department’s permissions but keep their individual ones. Open tasks must be reassigned or closed first. The audit trail keeps a full record.`}
          fields={[{ name: 'confirm', label: 'I understand this cannot be undone', type: 'checkbox', required: true }]}
          onSubmit={async () => { await adminService.deleteDepartment(id); toast.success('Department deleted.'); router.push('/admin/departments'); }} />
      )}
    </>
  );
}

function EditDepartmentDialog({ d, onClose, onSaved }: { d: DepartmentRow; onClose: () => void; onSaved: () => void }) {
  return (
    <ActionDialog open onClose={onClose} title={`Edit ${d.name}`}
      fields={[
        { name: 'name', label: 'Name', type: 'text', required: true, defaultValue: d.name },
        { name: 'description', label: 'Description', type: 'textarea', required: true, defaultValue: d.description },
        { name: 'isActive', label: 'Status', type: 'select', defaultValue: d.isActive ? 'true' : 'false', options: [{ value: 'true', label: 'Active – members receive its permissions' }, { value: 'false', label: 'Inactive – members do not receive its permissions' }] },
      ]}
      submitLabel="Save" onSubmit={async (v) => { await adminService.updateDepartment(d.id, { name: v.name, description: v.description, isActive: v.isActive === 'true' }); onSaved(); }} />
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
      <AdminHeader eyebrow="Administration" title="Roles & permissions" description="System roles are fixed. Custom roles bundle permissions; only super admins create them. Everyday access is best given through departments and individual permissions."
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
            { key: 'f', header: '', cell: (p) => <span className="flex gap-1">{p.sensitive && <Badge tone="coral">Sensitive</Badge>}{p.systemOnly && <Badge tone="blue">Super admin role only</Badge>}{p.superAdminDelegation && <Badge tone="blue">Granted by super admins</Badge>}{p.moneyHandling && <Badge tone="marigold">Money handling</Badge>}</span> },
          ]} />
      </Card>
      {editing && <RoleEditor role={editing === 'new' ? null : editing} catalog={catalog} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); void reload(); }} />}
    </Gate>
  );
}
