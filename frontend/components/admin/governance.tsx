'use client';

import { ArrowLeft, Ban, Building2, KeyRound, Lock, Pencil, Plus, ShieldAlert, Trash2, UserCog, UserPlus, Users } from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { Pagination } from '@/components/dashboard/pagination';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { FilterSelect, SelectField, TextareaField } from '@/components/ui/form-controls';
import { Badge, Card, EmptyState, ErrorState, FormAlert, Skeleton } from '@/components/ui/primitives';
import { Detail, StatusBadge, useEnumLabel } from '@/components/ui/status';
import { useDateFormat } from '@/hooks/use-date-format';
import { useAdmin } from '@/hooks/use-admin';
import { useFetch } from '@/hooks/use-fetch';
import { useToast } from '@/hooks/use-toast';
import { ApiError } from '@/lib/api';
import { errorMessage } from '@/lib/forms';
import { cn } from '@/lib/utils';
import { normalizePhone } from '@/lib/validation';
import { withDependents, withRequirements } from '@/lib/permission-links';
import { adminService } from '@/services/admin';
import type { DepartmentRow, PermissionDef, RoleRow, StaffDetailData, StaffMember } from '@/types/admin';
import { ActionDialog, AdminHeader, DataTable, Gate, SearchBox, SectionCard, Toolbar, useAction } from './ui';

const DOMAINS = ['system', 'operations', 'auctions', 'registration', 'finance', 'refunds', 'support', 'reports'] as const;
/** Permission areas, in the reader's language. */
function useDomainLabel() {
  const t = useTranslations('admin.governance.domains');
  return (d: string) => ((DOMAINS as readonly string[]).includes(d) ? t(d as (typeof DOMAINS)[number]) : d);
}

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
  const t = useTranslations('admin.governance');
  const domainLabel = useDomainLabel();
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
          <legend className="px-1 text-xs font-bold uppercase tracking-wide text-ink-muted">{domainLabel(domain)}</legend>
          <ul className="space-y-1.5">
            {perms.map((p) => {
              const locked = p.delegable === false;
              return (
                <li key={p.key}>
                  <label className={cn('flex items-start gap-2.5 rounded-lg px-1.5 py-1 text-sm', locked ? 'cursor-not-allowed opacity-60' : 'cursor-pointer hover:bg-paper')}>
                    <input type="checkbox" className="mt-0.5 size-4 accent-blue-600" checked={value.includes(p.key)} disabled={locked} onChange={() => toggle(p.key)} />
                    <span>
                      <span className="font-mono text-[0.8rem] font-semibold">{p.key}</span>
                      {p.sensitive && <ShieldAlert className="ml-1 inline size-3.5 text-coral-500" aria-label={t('sensitive')} />}
                      {locked && <Lock className="ml-1 inline size-3.5 text-ink-muted" aria-label={t('superOnly')} />}
                      <span className="block text-xs text-ink-soft">{p.description}</span>
                      {!!p.requires?.length && <span className="block text-[0.7rem] text-ink-muted">{t('alsoGives', { list: withRequirements(catalog, [p.key]).filter((x) => x !== p.key).join(', ') })}</span>}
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
  const t = useTranslations('admin.governance');
  const tc = useTranslations('admin.common');
  const enumLabel = useEnumLabel();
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
      toast.success(t('staffCreated'));
      onCreated();
    } catch (e) {
      if (e instanceof ApiError && e.fieldErrors) setErrors(Object.fromEntries(Object.entries(e.fieldErrors).map(([k, v]) => [k, v[0]])));
      setFormError(errorMessage(e));
    } finally { setBusy(false); }
  }
  return (
    <Dialog open={open} onClose={onClose} title={t('addStaff')} size="xl" description={t('addStaffDescription')}>
      <div className="space-y-4">
        {formError && <FormAlert>{formError}</FormAlert>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('fullName')} value={f.fullName} onChange={set('fullName')} error={errors.fullName} />
          <Field label={t('workEmail')} type="email" value={f.email} onChange={set('email')} error={errors.email} />
          <Field label={t('phone')} inputMode="tel" value={f.phone} onChange={set('phone')} error={errors.phone} />
          <Field label={t('temporaryPassword')} type="text" value={f.temporaryPassword} onChange={set('temporaryPassword')} error={errors.temporaryPassword} hint={t('passwordHint')} autoComplete="off" />
          <SelectField label={t('role')} value={f.roleId} onChange={set('roleId')} placeholder={t('chooseRole')} error={errors.roleId} options={roleOptions.map((r) => ({ value: r.id, label: `${r.name} · ${enumLabel('level', r.level)}` }))} />
          {chosenRole?.level !== 'SUPER_ADMIN' && (
            <div className="grid grid-cols-[minmax(0,1fr)_8rem] gap-2">
              <SelectField label={t('department')} optional value={f.departmentId} onChange={set('departmentId')} placeholder={tc('none')} hint={t('inheritHint')} options={(departments.data ?? []).filter((d) => d.isActive).map((d) => ({ value: d.id, label: d.name }))} />
              <SelectField label={t('position')} value={f.position} onChange={set('position')} disabled={!f.departmentId} options={[{ value: 'MEMBER', label: t('member') }, { value: 'HEAD', label: t('head') }]} />
            </div>
          )}
        </div>
        {can('permissions.manage') && (
          <div className="rounded-xl border border-line">
            <button type="button" onClick={() => setShowPerms((v) => !v)} className="flex w-full items-center justify-between px-4 py-3 text-left text-sm font-semibold">
              <span>{t('individualPermissions')} <span className="font-normal text-ink-muted">{t('selectedCount', { count: perms.length })}</span></span>
              <span className="text-blue-700">{showPerms ? t('hide') : t('choose')}</span>
            </button>
            {showPerms && <div className="border-t border-line p-4"><PermissionPicker catalog={catalog} value={perms} onChange={setPerms} /></div>}
          </div>
        )}
        <div className="flex justify-end gap-2"><Button variant="secondary" onClick={onClose}>{tc('cancel')}</Button><Button onClick={submit} loading={busy}>{t('createAccount')}</Button></div>
      </div>
    </Dialog>
  );
}

export function StaffList() {
  const t = useTranslations('admin.governance');
  const fmt = useDateFormat();
  const { can } = useAdmin();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const { data, error, loading, reload } = useFetch(() => adminService.staff({ q, status, page, limit: 25 }), [q, status, page]);
  return (
    <Gate any={['staff.read']}>
      <AdminHeader eyebrow={t('administration')} title={t('staff')} description={t('staffDescription')}
        action={can('staff.manage') && <Button onClick={() => setCreating(true)} leadingIcon={<UserPlus className="size-4" aria-hidden />}>{t('addStaffButton')}</Button>} />
      <Card>
        <Toolbar>
          <SearchBox placeholder={t('searchStaff')} onSearch={(v) => { setQ(v); setPage(1); }} />
          <FilterSelect label={t('status')} value={status} onChange={setStatus} options={[{ value: '', label: t('anyStatus') }, { value: 'ACTIVE', label: t('active') }, { value: 'SUSPENDED', label: t('suspended') }]} />
        </Toolbar>
        <DataTable rows={data?.items} loading={loading} error={error} onRetry={reload} rowHref={(s) => `/admin/staff/${s.id}`}
          empty={<EmptyState icon={<UserCog className="size-7" aria-hidden />} title={t('noStaff')} />}
          columns={[
            { key: 'name', header: t('name'), cell: (s: StaffMember) => <span><b>{s.fullName}</b>{s.mustChangePassword && <Badge tone="marigold" className="ml-2">{t('invitePending')}</Badge>}<span className="block text-xs text-ink-muted">{s.email}</span></span> },
            { key: 'roles', header: t('roles'), cell: (s: StaffMember) => <span className="flex flex-wrap gap-1">{s.roles.map((r) => <Badge key={r.role.id} tone={r.role.level === 'SUPER_ADMIN' ? 'coral' : r.role.level === 'ADMIN' ? 'blue' : 'neutral'}>{r.role.name}</Badge>)}</span> },
            { key: 'depts', header: t('departments'), hideOnMobile: true, cell: (s: StaffMember) => <span className="text-xs">{s.departmentMemberships.map((m) => `${m.department.name}${m.position === 'HEAD' ? ` (${t('headLower')})` : ''}`).join(', ') || '—'}</span> },
            { key: 'last', header: t('lastSignIn'), hideOnMobile: true, cell: (s: StaffMember) => <span className="text-xs">{s.lastLoginAt ? fmt.dateTime(s.lastLoginAt) : t('never')}</span> },
            { key: 'status', header: t('status'), cell: (s: StaffMember) => <StatusBadge status={s.status} /> },
          ]} />
        {data && <Pagination page={page} limit={25} total={data.total} onPage={setPage} />}
      </Card>
      {creating && <CreateStaffDialog open onClose={() => setCreating(false)} onCreated={() => { setCreating(false); void reload(); }} />}
    </Gate>
  );
}

/** Choose a staff member's departments in one step. Individual grants and denials are not touched. */
function StaffDepartmentsDialog({ data, onClose, onSaved }: { data: StaffDetailData; onClose: () => void; onSaved: () => void }) {
  const t = useTranslations('admin.governance');
  const tc = useTranslations('admin.common');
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
      toast.success(t('departmentsUpdated'));
      onSaved();
    } catch (e) { if (!(e instanceof ApiError && e.code === 'REAUTH_REQUIRED')) setErr(errorMessage(e)); } finally { setBusy(false); }
  }
  const rows = (departments.data ?? []).filter((d) => d.isActive || chosen[d.id]);
  return (
    <Dialog open onClose={onClose} title={t('departmentsOf', { name: data.user.fullName })} size="lg" description={t('departmentsOfDescription')}>
      <div className="space-y-4">
        {err && <FormAlert>{err}</FormAlert>}
        {departments.loading && !departments.data ? <Skeleton className="h-40" /> : (
          <ul className="divide-y divide-line rounded-xl border border-line">
            {rows.length === 0 && <li className="px-4 py-3 text-sm text-ink-muted">{t('noDepartments')}</li>}
            {rows.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
                <label className="flex min-w-0 cursor-pointer items-start gap-2.5 text-sm">
                  <input type="checkbox" className="mt-0.5 size-4 accent-blue-600" checked={!!chosen[d.id]} onChange={() => toggle(d.id)} />
                  <span><b>{d.name}</b><span className="block text-xs text-ink-muted">{t('permissionCount', { count: d.permissions.length })}{!d.isActive && ` · ${t('inactiveLower')}`}</span></span>
                </label>
                {chosen[d.id] && (
                  <select aria-label={t('positionIn', { name: d.name })} value={chosen[d.id]} onChange={(e) => setChosen((c) => ({ ...c, [d.id]: e.target.value as 'HEAD' | 'MEMBER' }))} className="h-8 rounded-lg border border-line-strong px-2 text-sm">
                    <option value="MEMBER">{t('member')}</option><option value="HEAD">{t('head')}</option>
                  </select>
                )}
              </li>
            ))}
          </ul>
        )}
        <div className="flex justify-end gap-2"><Button variant="secondary" onClick={onClose}>{tc('cancel')}</Button><Button onClick={save} loading={busy}>{t('saveDepartments')}</Button></div>
      </div>
    </Dialog>
  );
}

export function StaffDetail({ id }: { id: string }) {
  const t = useTranslations('admin.governance');
  const enumLabel = useEnumLabel();
  const fmt = useDateFormat();
  const { can, me } = useAdmin();
  const toast = useToast();
  const catalog = useCatalog();
  const { data, error, loading, reload } = useFetch(() => adminService.staffMember(id), [id]);
  const roles = useFetch(() => adminService.roles());
  const [dialog, setDialog] = useState<null | 'grant' | 'deny' | 'role' | 'status' | 'departments'>(null);
  const { busy, run } = useAction();
  if (loading && !data) return <Skeleton className="h-96" />;
  if (error || !data) return <ErrorState message={error ?? t('notFound')} onRetry={reload} />;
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
        <span className="flex items-center gap-1.5 font-mono text-sm font-bold">{g.permission.key}{g.effect === 'DENY' && <Badge tone="coral">{t('denied')}</Badge>}</span>
        <span className="block text-xs text-ink-soft">{describePerm(catalog, g.permission.key)}</span>
        <span className="block text-xs text-ink-muted">{g.reason} · {t('byName', { name: g.grantedBy?.fullName ?? '—' })}{g.expiresAt ? ` · ${t('until', { date: fmt.dateTime(g.expiresAt) })}` : ''}</span>
      </span>
      {canPerms && delegable.some((p) => p.key === g.permission.key) && (
        <Button size="sm" variant="ghost" loading={busy === g.id} onClick={() => run(g.id, async () => { const r = await adminService.revokePermission(id, g.permission.key); if (r?.alsoRevoked?.length) toast.success(t('alsoRemoved', { list: r.alsoRevoked.join(', ') })); }, g.effect === 'DENY' ? t('denialLifted') : t('permissionRemoved'), reload)}>{g.effect === 'DENY' ? t('lift') : t('remove')}</Button>
      )}
    </li>
  );

  return (
    <Gate any={['staff.read']}>
      <Link href="/admin/staff" className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-blue-700 hover:underline"><ArrowLeft className="size-4" aria-hidden />{t('staff')}</Link>
      <AdminHeader eyebrow={enumLabel('level', data.level)} title={u.fullName} description={`${u.email} · ${u.phone}`}
        action={manageable && can('staff.manage') && <Button variant={suspend ? 'dangerOutline' : 'primary'} onClick={() => setDialog('status')}>{suspend ? t('suspend') : t('reactivate')}</Button>} />
      {self && <p className="mb-6 flex items-center gap-2 rounded-xl bg-marigold-300/30 px-4 py-3 text-sm font-semibold text-[#7a5200]"><Lock className="size-4" aria-hidden />{t('ownAccount')}</p>}
      {!self && !manageable && <p className="mb-6 flex items-center gap-2 rounded-xl bg-paper-deep px-4 py-3 text-sm font-semibold text-ink-soft"><Lock className="size-4" aria-hidden />{t('seniorOnly')}</p>}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="space-y-6">
          <SectionCard title={t('account')}>
            <dl className="grid grid-cols-2 gap-5 p-5">
              <Detail label={t('status')}><StatusBadge status={u.status} /></Detail>
              <Detail label={t('tier')}>{enumLabel('level', data.level)}</Detail>
              <Detail label={t('created')}>{fmt.date(u.createdAt)}</Detail>
              <Detail label={t('lastSignIn')}>{u.lastLoginAt ? fmt.dateTime(u.lastLoginAt) : t('never')}</Detail>
            </dl>
          </SectionCard>
          <SectionCard title={t('roles')} action={manageable && can('roles.manage') && <Button size="sm" variant="secondary" onClick={() => setDialog('role')} leadingIcon={<Plus className="size-4" aria-hidden />}>{t('assignRole')}</Button>}>
            <ul className="divide-y divide-line">
              {u.roles.map((r) => (
                <li key={r.role.id} className="flex items-center justify-between gap-3 px-5 py-3">
                  <span><b>{r.role.name}</b><span className="block text-xs text-ink-muted">{enumLabel('level', r.role.level)} · {t('since', { date: fmt.date(r.assignedAt) })}</span></span>
                  {manageable && can('roles.manage') && u.roles.length > 1 && <Button size="sm" variant="ghost" loading={busy === r.role.id} onClick={() => run(r.role.id, () => adminService.removeRole(id, r.role.id), t('roleRemoved'), reload)}>{t('remove')}</Button>}
                </li>
              ))}
            </ul>
          </SectionCard>
          <SectionCard title={t('departments')} description={t('departmentsCardDescription')}
            action={canDepts && <Button size="sm" variant="secondary" onClick={() => setDialog('departments')} leadingIcon={<Users className="size-4" aria-hidden />}>{t('change')}</Button>}>
            <ul className="divide-y divide-line">
              {u.departmentMemberships.length === 0 && <li className="px-5 py-4 text-sm text-ink-muted">{t('notInDepartment')}</li>}
              {u.departmentMemberships.map((m) => <li key={m.department.id}><Link href={`/admin/departments/${m.department.id}`} className="flex justify-between px-5 py-3 hover:bg-paper"><b>{m.department.name}</b><Badge tone={m.position === 'HEAD' ? 'blue' : 'neutral'}>{m.position === 'HEAD' ? t('head') : t('member')}</Badge></Link></li>)}
            </ul>
          </SectionCard>
          <SectionCard title={t('individualPermissions')} description={t('individualDescription')}
            action={canPerms && (
              <div className="flex gap-2">
                <Button size="sm" variant="secondary" onClick={() => setDialog('grant')} leadingIcon={<KeyRound className="size-4" aria-hidden />}>{t('grant')}</Button>
                <Button size="sm" variant="ghost" onClick={() => setDialog('deny')} leadingIcon={<Ban className="size-4" aria-hidden />}>{t('deny')}</Button>
              </div>
            )}>
            <ul className="divide-y divide-line">
              {!grants.length && !denials.length && <li className="px-5 py-4 text-sm text-ink-muted">{t('none')}</li>}
              {grants.map(overrideRow)}
              {denials.map(overrideRow)}
            </ul>
          </SectionCard>
        </div>
        <SectionCard title={t('effective')} description={t('effectiveDescription')}>
          <ul className="divide-y divide-line">
            {data.effectivePermissions.map((p) => {
              const def = catalog.find((c) => c.key === p.key);
              return (
                <li key={p.key} className="px-5 py-2.5">
                  <p className="flex items-center gap-1.5 font-mono text-[0.82rem] font-bold">{p.key}{def?.sensitive && <ShieldAlert className="size-3.5 text-coral-500" aria-label={t('sensitive')} />}</p>
                  <p className="text-xs text-ink-soft">{def?.description}</p>
                  <p className="mt-1 flex flex-wrap gap-1">{p.sources.map((s) => <span key={s} className="rounded bg-paper-deep px-1.5 text-[0.7rem] font-semibold text-ink-soft">{s}</span>)}</p>
                </li>
              );
            })}
            {data.deniedPermissions.map((p) => (
              <li key={`deny-${p.key}`} className="bg-coral-50/60 px-5 py-2.5">
                <p className="flex items-center gap-1.5 font-mono text-[0.82rem] font-bold text-coral-700 line-through decoration-1">{p.key}</p>
                <p className="text-xs text-ink-soft">{p.overrides.length ? t('deniedOverriding', { list: p.overrides.join(', ') }) : t('deniedForPerson')}</p>
              </li>
            ))}
          </ul>
        </SectionCard>
      </div>

      {dialog === 'grant' && (
        <ActionDialog open onClose={() => setDialog(null)} title={t('grantTitle')} description={t('grantDescription')}
          fields={[
            { name: 'permission', label: t('permission'), type: 'select', required: true, options: delegable.filter((p) => !data.effectivePermissions.some((e) => e.key === p.key)).map((p) => ({ value: p.key, label: `${p.key} — ${p.description}` })) },
            { name: 'reason', label: t('reason'), type: 'textarea', required: true },
            { name: 'expiresAt', label: t('expires'), type: 'datetime-local', hint: t('expiresHint') },
          ]} submitLabel={t('grant')} onSubmit={async (v) => {
            const r = await adminService.grantPermission(id, { ...(v as any), effect: 'ALLOW' });
            toast.success(r.alsoGranted?.length ? t('grantedWith', { list: r.alsoGranted.join(', ') }) : t('granted'));
            void reload();
          }} />
      )}
      {dialog === 'deny' && (
        <ActionDialog open onClose={() => setDialog(null)} title={t('denyTitle')} description={t('denyDescription')}
          fields={[
            { name: 'permission', label: t('permission'), type: 'select', required: true, options: delegable.filter((p) => data.effectivePermissions.some((e) => e.key === p.key)).map((p) => ({ value: p.key, label: `${p.key} — ${p.description}` })) },
            { name: 'reason', label: t('reason'), type: 'textarea', required: true },
            { name: 'expiresAt', label: t('untilField'), type: 'datetime-local', hint: t('untilHint') },
          ]} submitLabel={t('deny')} variant="danger" onSubmit={async (v) => { await adminService.grantPermission(id, { ...(v as any), effect: 'DENY' }); void reload(); }} />
      )}
      {dialog === 'departments' && <StaffDepartmentsDialog data={data} onClose={() => setDialog(null)} onSaved={() => { setDialog(null); void reload(); }} />}
      <ActionDialog open={dialog === 'role'} onClose={() => setDialog(null)} title={t('assignRoleTitle')}
        fields={[{ name: 'roleId', label: t('role'), type: 'select', required: true, options: (roles.data ?? []).filter((r) => r.level !== 'CUSTOMER' && !u.roles.some((x) => x.role.id === r.id)).map((r) => ({ value: r.id, label: `${r.name} · ${enumLabel('level', r.level)}` })) }]}
        submitLabel={t('assign')} onSubmit={async (v) => { await adminService.assignRole(id, v.roleId); void reload(); }} />
      <ActionDialog open={dialog === 'status'} onClose={() => setDialog(null)} title={suspend ? t('suspendName', { name: u.fullName }) : t('reactivateName', { name: u.fullName })} description={suspend ? t('suspendDescription') : undefined}
        fields={[{ name: 'reason', label: t('reason'), type: 'textarea', required: true }]} submitLabel={suspend ? t('suspend') : t('reactivate')} variant={suspend ? 'danger' : 'primary'}
        onSubmit={async (v) => { await adminService.staffStatus(id, suspend ? 'SUSPENDED' : 'ACTIVE', v.reason); void reload(); }} />
    </Gate>
  );
}

// ------------------------------------------------------------------ departments

export function DepartmentList() {
  const t = useTranslations('admin.governance');
  const { can } = useAdmin();
  const { data, error, loading, reload } = useFetch(() => adminService.departments());
  const [creating, setCreating] = useState(false);
  return (
    <>
      <AdminHeader eyebrow={t('administration')} title={t('departments')} description={t('departmentsDescription')}
        action={can('departments.manage') && <Button onClick={() => setCreating(true)} leadingIcon={<Plus className="size-4" aria-hidden />}>{t('newDepartment')}</Button>} />
      {loading && !data ? <Skeleton className="h-64" /> : error && !data ? <ErrorState message={error} onRetry={reload} /> : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {data?.length === 0 && <EmptyState icon={<Building2 className="size-7" aria-hidden />} title={t('noDepartments')} />}
          {data?.map((d) => (
            <Link key={d.id} href={`/admin/departments/${d.id}`} className={cn('rounded-[1.1rem] border border-line bg-white p-5 transition-colors hover:border-blue-300', !d.isActive && 'opacity-60')}>
              <div className="flex items-start justify-between gap-3"><span className="grid size-10 place-items-center rounded-xl bg-blue-50 text-blue-600"><Building2 className="size-5" aria-hidden /></span>{!d.isActive && <Badge>{t('inactive')}</Badge>}</div>
              <h2 className="mt-3 text-lg font-bold">{d.name}</h2>
              <p className="mt-1 line-clamp-2 text-sm text-ink-soft">{d.description}</p>
              <p className="mt-4 text-xs font-semibold text-ink-muted">{t('departmentStats', { members: d.memberCount ?? 0, permissions: d.permissions.length, tasks: d.openTasks ?? 0 })}</p>
              {!!d.heads?.length && <p className="mt-1 text-xs text-ink-muted">{t('heads', { names: d.heads.map((h) => h.fullName).join(', ') })}</p>}
            </Link>
          ))}
        </div>
      )}
      <ActionDialog open={creating} onClose={() => setCreating(false)} title={t('newDepartment')}
        fields={[{ name: 'key', label: t('key'), type: 'text', required: true, placeholder: 'LOGISTICS', hint: t('keyHint') }, { name: 'name', label: t('name'), type: 'text', required: true }, { name: 'description', label: t('description'), type: 'textarea', required: true }]}
        submitLabel={t('create')} onSubmit={async (v) => { await adminService.createDepartment(v); void reload(); }} />
    </>
  );
}

export function DepartmentDetail({ id }: { id: string }) {
  const t = useTranslations('admin.governance');
  const tc = useTranslations('admin.common');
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
  if (error || !d) return <ErrorState message={error ?? t('notFound')} onRetry={reload} />;
  const manager = can('departments.manage');
  const memberIds = new Set(d.members?.map((m) => m.user.id));
  const isMember = !!me && memberIds.has(me.user.id);

  async function savePerms() {
    if (!editing) return;
    setSaving(true);
    try { await adminService.setDepartmentPermissions(id, editing); toast.success(t('departmentPermsSaved')); setEditing(null); void reload(); }
    catch (e) { if (!(e instanceof ApiError && e.code === 'REAUTH_REQUIRED')) toast.error(errorMessage(e)); } finally { setSaving(false); }
  }

  return (
    <>
      <Link href="/admin/departments" className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-blue-700 hover:underline"><ArrowLeft className="size-4" aria-hidden />{t('departments')}</Link>
      <AdminHeader eyebrow={d.key} title={d.name} description={d.description}
        action={manager && !isMember && (
          <div className="flex flex-wrap gap-2">
            {d.isActive && <Button onClick={() => setDialog('add')} leadingIcon={<UserPlus className="size-4" aria-hidden />}>{t('addMember')}</Button>}
            <Button variant="secondary" onClick={() => setDialog('edit')} leadingIcon={<Pencil className="size-4" aria-hidden />}>{tc('edit')}</Button>
            <Button variant="dangerOutline" onClick={() => setDialog('delete')} leadingIcon={<Trash2 className="size-4" aria-hidden />}>{t('delete')}</Button>
          </div>
        )} />
      {!d.isActive && <p className="mb-6 rounded-xl bg-paper-deep px-4 py-3 text-sm font-semibold text-ink-soft">{t('inactiveNote')}</p>}
      {isMember && (manager || can('permissions.manage')) && <p className="mb-6 flex items-center gap-2 rounded-xl bg-marigold-300/30 px-4 py-3 text-sm font-semibold text-[#7a5200]"><Lock className="size-4" aria-hidden />{t('memberNote')}</p>}
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <SectionCard title={t('members')} description={t('membersDescription')}>
          <ul className="divide-y divide-line">
            {!d.members?.length && <li className="px-5 py-4 text-sm text-ink-muted">{t('noMembers')}</li>}
            {d.members?.map((m) => {
              const self = m.user.id === me?.user.id;
              return (
                <li key={m.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                  <Link href={`/admin/staff/${m.user.id}`} className="min-w-0"><b className="hover:underline">{m.user.fullName}</b>{self && <span className="text-xs text-ink-muted"> ({tc('you')})</span>}<span className="block text-xs text-ink-muted">{m.user.email}</span></Link>
                  <div className="flex items-center gap-2">
                    {manager && !self ? (
                      <select aria-label={t('positionOf', { name: m.user.fullName })} value={m.position} onChange={(e) => run(m.id, () => adminService.updateMember(id, m.user.id, e.target.value as 'HEAD' | 'MEMBER'), t('positionUpdated'), reload)} className="h-8 rounded-lg border border-line-strong px-2 text-sm">
                        <option value="MEMBER">{t('member')}</option><option value="HEAD">{t('head')}</option>
                      </select>
                    ) : <Badge tone={m.position === 'HEAD' ? 'blue' : 'neutral'}>{m.position === 'HEAD' ? t('head') : t('member')}</Badge>}
                    {manager && !self && <button type="button" aria-label={t('removeName', { name: m.user.fullName })} onClick={() => run(`rm${m.id}`, () => adminService.removeMember(id, m.user.id), t('memberRemoved'), reload)} disabled={busy === `rm${m.id}`} className="grid size-8 place-items-center rounded-lg text-ink-muted hover:bg-coral-50 hover:text-coral-700"><Trash2 className="size-4" aria-hidden /></button>}
                  </div>
                </li>
              );
            })}
          </ul>
        </SectionCard>
        <SectionCard title={t('departmentPermissions')} description={t('departmentPermissionsDescription')}
          action={can('permissions.manage') && !isMember && (editing ? <div className="flex gap-2"><Button size="sm" variant="secondary" onClick={() => setEditing(null)}>{tc('cancel')}</Button><Button size="sm" onClick={savePerms} loading={saving}>{tc('save')}</Button></div> : <Button size="sm" variant="secondary" onClick={() => setEditing(d.permissions)}>{tc('edit')}</Button>)}>
          <div className="p-5">
            {editing ? <PermissionPicker catalog={catalog} value={editing} onChange={setEditing} /> : (
              <ul className="space-y-2">
                {d.permissions.map((k) => <li key={k} className="text-sm"><span className="font-mono text-[0.82rem] font-bold">{k}</span><span className="block text-xs text-ink-soft">{describePerm(catalog, k)}</span></li>)}
                {!d.permissions.length && <li className="text-sm text-ink-muted">{t('noPermissions')}</li>}
              </ul>
            )}
          </div>
        </SectionCard>
      </div>
      {dialog === 'add' && (
        <ActionDialog open onClose={() => setDialog(null)} title={t('addMemberTo', { name: d.name })} description={t('addMemberDescription')}
          fields={[
            { name: 'userId', label: t('staffMember'), type: 'select', required: true, options: (staff.data ?? []).filter((s) => !memberIds.has(s.id) && s.id !== me?.user.id).map((s) => ({ value: s.id, label: `${s.fullName} · ${s.email}` })) },
            { name: 'position', label: t('position'), type: 'select', defaultValue: 'MEMBER', options: [{ value: 'MEMBER', label: t('member') }, { value: 'HEAD', label: t('head') }] },
          ]}
          submitLabel={t('addMember')} onSubmit={async (v) => { await adminService.addMember(id, v.userId, v.position ?? 'MEMBER'); void reload(); }} />
      )}
      {dialog === 'edit' && <EditDepartmentDialog d={d} onClose={() => setDialog(null)} onSaved={() => { setDialog(null); void reload(); }} />}
      {dialog === 'delete' && (
        <ActionDialog open onClose={() => setDialog(null)} title={t('deleteName', { name: d.name })} variant="danger" submitLabel={t('deleteDepartment')}
          description={t('deleteDescription', { count: d.members?.length ?? 0 })}
          fields={[{ name: 'confirm', label: t('cannotUndo'), type: 'checkbox', required: true }]}
          onSubmit={async () => { await adminService.deleteDepartment(id); toast.success(t('departmentDeleted')); router.push('/admin/departments'); }} />
      )}
    </>
  );
}

function EditDepartmentDialog({ d, onClose, onSaved }: { d: DepartmentRow; onClose: () => void; onSaved: () => void }) {
  const t = useTranslations('admin.governance');
  const tc = useTranslations('admin.common');
  return (
    <ActionDialog open onClose={onClose} title={t('editName', { name: d.name })}
      fields={[
        { name: 'name', label: t('name'), type: 'text', required: true, defaultValue: d.name },
        { name: 'description', label: t('description'), type: 'textarea', required: true, defaultValue: d.description },
        { name: 'isActive', label: t('status'), type: 'select', defaultValue: d.isActive ? 'true' : 'false', options: [{ value: 'true', label: t('activeOption') }, { value: 'false', label: t('inactiveOption') }] },
      ]}
      submitLabel={tc('save')} onSubmit={async (v) => { await adminService.updateDepartment(d.id, { name: v.name, description: v.description, isActive: v.isActive === 'true' }); onSaved(); }} />
  );
}

// ------------------------------------------------------------------ roles

function RoleEditor({ role, catalog, onClose, onSaved }: { role: RoleRow | null; catalog: PermissionDef[]; onClose: () => void; onSaved: () => void }) {
  const t = useTranslations('admin.governance');
  const tc = useTranslations('admin.common');
  const enumLabel = useEnumLabel();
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
      toast.success(role ? t('roleUpdated') : t('roleCreated'));
      onSaved();
    } catch (e) { if (!(e instanceof ApiError && e.code === 'REAUTH_REQUIRED')) setErr(errorMessage(e)); } finally { setBusy(false); }
  }
  return (
    <Dialog open onClose={onClose} title={role ? t('editName', { name: role.name }) : t('newRole')} size="xl">
      <div className="space-y-4">
        {err && <FormAlert>{err}</FormAlert>}
        <div className="grid gap-4 sm:grid-cols-[1fr_12rem]">
          <Field label={t('name')} value={name} onChange={(e) => setName(e.target.value.toUpperCase())} disabled={!!role} placeholder="PAYMENT_REVIEWER" />
          <SelectField label={t('tier')} value={level} onChange={(e) => setLevel(e.target.value as 'STAFF' | 'ADMIN')} disabled={!!role} options={[{ value: 'STAFF', label: enumLabel('level', 'STAFF') }, { value: 'ADMIN', label: enumLabel('level', 'ADMIN') }]} />
        </div>
        <TextareaField label={t('description')} rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
        <PermissionPicker catalog={catalog} value={perms} onChange={setPerms} />
        <div className="flex justify-end gap-2"><Button variant="secondary" onClick={onClose}>{tc('cancel')}</Button><Button onClick={save} loading={busy}>{t('saveRole')}</Button></div>
      </div>
    </Dialog>
  );
}

export function RolesView() {
  const t = useTranslations('admin.governance');
  const tc = useTranslations('admin.common');
  const enumLabel = useEnumLabel();
  const domainLabel = useDomainLabel();
  const { can } = useAdmin();
  const catalog = useCatalog();
  const { data, error, loading, reload } = useFetch(() => adminService.roles());
  const [editing, setEditing] = useState<RoleRow | 'new' | null>(null);
  const { busy, run } = useAction();
  return (
    <Gate any={['staff.read']}>
      <AdminHeader eyebrow={t('administration')} title={t('rolesTitle')} description={t('rolesDescription')}
        action={can('roles.manage') && <Button onClick={() => setEditing('new')} leadingIcon={<Plus className="size-4" aria-hidden />}>{t('newRole')}</Button>} />
      {loading && !data ? <Skeleton className="h-64" /> : error && !data ? <ErrorState message={error} onRetry={reload} /> : (
        <div className="grid gap-4 lg:grid-cols-2">
          {data?.filter((r) => r.level !== 'CUSTOMER').map((r) => (
            <Card key={r.id} className="p-5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div><h2 className="font-mono text-base font-bold">{r.name}</h2><p className="text-xs text-ink-muted">{t('roleStats', { tier: enumLabel('level', r.level), count: r.userCount })} · {r.isSystem ? t('systemRole') : t('customRole')}</p></div>
                {!r.isSystem && can('roles.manage') && (
                  <div className="flex gap-1">
                    <Button size="sm" variant="secondary" onClick={() => setEditing(r)}>{tc('edit')}</Button>
                    {r.userCount === 0 && <Button size="sm" variant="ghost" loading={busy === r.id} onClick={() => run(r.id, () => adminService.deleteRole(r.id), t('roleDeleted'), reload)}>{t('delete')}</Button>}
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
        <div className="border-b border-line px-5 py-4"><h2 className="text-base font-bold">{t('catalogue')}</h2><p className="text-sm text-ink-soft">{t('catalogueDescription')}</p></div>
        <DataTable rows={catalog.map((p) => ({ ...p, id: p.key }))} empty={<EmptyState icon={<KeyRound className="size-7" aria-hidden />} title={t('loading')} />}
          columns={[
            { key: 'k', header: t('permission'), cell: (p) => <span className="font-mono text-[0.82rem] font-bold">{p.key}</span> },
            { key: 'd', header: t('area'), cell: (p) => domainLabel(p.domain) },
            { key: 'x', header: t('allows'), cell: (p) => <span className="text-ink-soft">{p.description}</span> },
            { key: 'f', header: '', cell: (p) => <span className="flex gap-1">{p.sensitive && <Badge tone="coral">{t('sensitive')}</Badge>}{p.systemOnly && <Badge tone="blue">{t('superRoleOnly')}</Badge>}{p.superAdminDelegation && <Badge tone="blue">{t('grantedBySuper')}</Badge>}{p.moneyHandling && <Badge tone="marigold">{t('moneyHandling')}</Badge>}</span> },
          ]} />
      </Card>
      {editing && <RoleEditor role={editing === 'new' ? null : editing} catalog={catalog} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); void reload(); }} />}
    </Gate>
  );
}
