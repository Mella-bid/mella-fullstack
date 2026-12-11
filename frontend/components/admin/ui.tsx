'use client';

import { Lock, Search } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { Button, type ButtonVariant } from '@/components/ui/button';
import { Checkbox, Field } from '@/components/ui/field';
import { Dialog } from '@/components/ui/dialog';
import { SelectField, TextareaField } from '@/components/ui/form-controls';
import { Card, EmptyState, ErrorState, FormAlert, Skeleton } from '@/components/ui/primitives';
import { useAdmin } from '@/hooks/use-admin';
import { useToast } from '@/hooks/use-toast';
import { ApiError } from '@/lib/api';
import { errorMessage } from '@/lib/forms';
import { fromAddisInput } from '@/lib/time';
import { cn } from '@/lib/utils';

/** Hides a page from people without the permission. The API refuses them regardless. */
export function Gate({ any, children }: { any: string[]; children: ReactNode }) {
  const { can } = useAdmin();
  if (!can(...any)) {
    return (
      <Card>
        <EmptyState icon={<Lock className="size-7" aria-hidden />} title="You do not have access to this area">
          Access is granted per person or department by a super admin. Ask your department head if you need it.
        </EmptyState>
      </Card>
    );
  }
  return <>{children}</>;
}

export function AdminHeader({ title, description, action, eyebrow }: { title: string; description?: string; action?: ReactNode; eyebrow?: string }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {eyebrow && <p className="text-xs font-bold uppercase tracking-[0.14em] text-blue-700">{eyebrow}</p>}
        <h1 className="display-wide mt-1 text-[1.75rem] font-extrabold leading-tight sm:text-3xl">{title}</h1>
        {description && <p className="mt-1.5 max-w-2xl text-ink-soft">{description}</p>}
      </div>
      {action && <div className="flex flex-wrap gap-2">{action}</div>}
    </div>
  );
}

export function Toolbar({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3 sm:px-5">{children}</div>;
}

export function SearchBox({ placeholder, onSearch }: { placeholder: string; onSearch: (q: string) => void }) {
  const [q, setQ] = useState('');
  return (
    <form role="search" className="relative min-w-[12rem] basis-full sm:basis-auto sm:flex-1 sm:max-w-xs" onSubmit={(e) => { e.preventDefault(); onSearch(q.trim()); }}>
      <label className="sr-only" htmlFor="admin-search">{placeholder}</label>
      <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-muted" aria-hidden />
      <input id="admin-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} className="h-9 w-full rounded-lg border border-line-strong bg-white pl-9 pr-3 text-sm focus:border-blue-500 focus:outline-none focus:ring-4 focus:ring-blue-500/15" />
    </form>
  );
}

export interface Column<T> { key: string; header: string; cell: (row: T) => ReactNode; className?: string; hideOnMobile?: boolean }

/** Accessible table that stays readable on phones (secondary columns collapse). */
export function DataTable<T extends { id: string }>({ rows, columns, onRowClick, empty, loading, error, onRetry, rowHref }: {
  rows: T[] | undefined; columns: Column<T>[]; onRowClick?: (row: T) => void; rowHref?: (row: T) => string;
  empty: ReactNode; loading?: boolean; error?: string | null; onRetry?: () => void;
}) {
  const router = useRouter();
  if (loading && !rows) return <div className="space-y-2 p-4"><Skeleton className="h-11" /><Skeleton className="h-11" /><Skeleton className="h-11" /></div>;
  if (error && !rows) return <ErrorState message={error} onRetry={onRetry} />;
  if (!rows?.length) return <>{empty}</>;
  const open = (r: T) => { if (rowHref) router.push(rowHref(r)); else onRowClick?.(r); };
  const clickable = !!(onRowClick || rowHref);
  const [lead, ...rest] = columns;
  return (
    <>
    {/* Phones: one card per row, the first column as its heading and the rest as labelled facts. */}
    <ul className="divide-y divide-line md:hidden">
      {rows.map((r) => (
        <li key={r.id}>
          <div role={clickable ? 'link' : undefined} tabIndex={clickable ? 0 : undefined} onClick={clickable ? () => open(r) : undefined}
            onKeyDown={(e) => { if (clickable && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); open(r); } }}
            className={cn('block px-4 py-3.5', clickable && 'cursor-pointer active:bg-blue-50/60')}>
            <div className="min-w-0 text-sm">{lead.cell(r)}</div>
            {rest.length > 0 && (
              <dl className="mt-2.5 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                {rest.filter((c) => c.header && !c.hideOnMobile).map((c) => (
                  <div key={c.key} className="min-w-0">
                    <dt className="text-[0.7rem] font-bold uppercase tracking-wide text-ink-muted">{c.header}</dt>
                    <dd className="mt-0.5 min-w-0 break-words">{c.cell(r)}</dd>
                  </div>
                ))}
              </dl>
            )}
            {rest.filter((c) => !c.header).map((c) => <div key={c.key} className="mt-2.5 flex flex-wrap gap-2">{c.cell(r)}</div>)}
          </div>
        </li>
      ))}
    </ul>
    <div className="hidden overflow-x-auto md:block">
      <table className="w-full min-w-[36rem] text-left text-sm">
        <thead className="bg-paper text-xs font-bold uppercase tracking-wide text-ink-muted">
          <tr>{columns.map((c) => <th key={c.key} scope="col" className={cn('px-4 py-2.5 sm:px-5', c.hideOnMobile && 'hidden md:table-cell', c.className)}>{c.header}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((r) => (
            <tr key={r.id} className={cn('transition-colors', clickable && 'cursor-pointer hover:bg-blue-50/50 focus-visible:bg-blue-50/50')} onClick={() => open(r)}
              onKeyDown={(e) => { if (clickable && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); open(r); } }}
              tabIndex={clickable ? 0 : undefined}>
              {columns.map((c) => <td key={c.key} className={cn('px-4 py-3 align-middle sm:px-5', c.hideOnMobile && 'hidden md:table-cell', c.className)}>{c.cell(r)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
    </>
  );
}

export type FieldSpec =
  | { name: string; label: string; type: 'text' | 'number' | 'datetime-local' | 'password'; required?: boolean; hint?: string; placeholder?: string; defaultValue?: string; mono?: boolean }
  | { name: string; label: string; type: 'textarea'; required?: boolean; hint?: string; defaultValue?: string; rows?: number }
  | { name: string; label: string; type: 'select'; options: { value: string; label: string }[]; required?: boolean; hint?: string; defaultValue?: string; placeholder?: string }
  | { name: string; label: string; type: 'checkbox'; required?: boolean; hint?: string };

/**
 * Generic "do something with a note" dialog used for approvals, rejections and workflow steps.
 * Server-side field errors are mapped back onto the fields.
 */
export function ActionDialog({ open, onClose, title, description, fields, submitLabel, variant = 'primary', onSubmit, children, size }: {
  open: boolean; onClose: () => void; title: string; description?: string; fields: FieldSpec[]; submitLabel: string; variant?: ButtonVariant;
  onSubmit: (values: Record<string, any>) => Promise<unknown>; children?: ReactNode; size?: 'md' | 'lg';
}) {
  const toast = useToast();
  const initial = () => Object.fromEntries(fields.map((f) => [f.name, f.type === 'checkbox' ? false : ('defaultValue' in f && f.defaultValue) || '']));
  const [values, setValues] = useState<Record<string, any>>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  async function submit() {
    setErrors({}); setFormError(null);
    const missing = fields.filter((f) => f.required && (f.type === 'checkbox' ? !values[f.name] : !String(values[f.name] ?? '').trim()));
    if (missing.length) { setErrors(Object.fromEntries(missing.map((f) => [f.name, f.type === 'checkbox' ? 'Please confirm.' : 'Required.']))); return; }
    setBusy(true);
    try {
      const out: Record<string, any> = {};
      for (const f of fields) {
        const v = values[f.name];
        if (f.type === 'checkbox') out[f.name] = !!v;
        else if (v === '' || v === undefined) continue;
        else if (f.type === 'number') out[f.name] = Number(v);
        // Staff enter every time in Addis Ababa time, whatever their device is set to.
        else if (f.type === 'datetime-local') out[f.name] = fromAddisInput(v);
        else out[f.name] = v;
      }
      await onSubmit(out);
      setValues(initial());
      onClose();
    } catch (e) {
      if (e instanceof ApiError && e.fieldErrors) {
        const fe = Object.fromEntries(Object.entries(e.fieldErrors).map(([k, v]) => [k, v[0]]));
        setErrors(fe);
        if (!fields.some((f) => fe[f.name])) setFormError(e.message);
      } else if (e instanceof ApiError && e.code === 'REAUTH_REQUIRED') {
        setFormError('Password confirmation was cancelled.');
      } else { setFormError(errorMessage(e)); toast.error(errorMessage(e)); }
    } finally { setBusy(false); }
  }

  const set = (name: string, v: unknown) => setValues((s) => ({ ...s, [name]: v }));
  return (
    <Dialog open={open} onClose={onClose} title={title} description={description} size={size}>
      <div className="space-y-4">
        {children}
        {formError && <FormAlert>{formError}</FormAlert>}
        {fields.map((f) => {
          const err = errors[f.name];
          if (f.type === 'textarea') return <TextareaField key={f.name} label={f.label} hint={f.hint} rows={f.rows ?? 3} value={values[f.name]} onChange={(e) => set(f.name, e.target.value)} error={err} optional={!f.required} />;
          if (f.type === 'select') return <SelectField key={f.name} label={f.label} hint={f.hint} options={f.options} placeholder={f.placeholder ?? 'Choose…'} value={values[f.name]} onChange={(e) => set(f.name, e.target.value)} error={err} />;
          if (f.type === 'checkbox') return <Checkbox key={f.name} label={f.label} checked={!!values[f.name]} onChange={(e) => set(f.name, e.target.checked)} error={err} />;
          return <Field key={f.name} label={f.type === 'datetime-local' && !f.label.includes('Addis') ? `${f.label} (Addis Ababa time)` : f.label} type={f.type} hint={f.hint} placeholder={f.placeholder} value={values[f.name]} onChange={(e) => set(f.name, e.target.value)} error={err} optional={!f.required} className={f.mono ? 'font-mono uppercase' : undefined} step={f.type === 'number' ? '0.01' : undefined} />;
        })}
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button variant={variant} onClick={submit} loading={busy}>{submitLabel}</Button>
        </div>
      </div>
    </Dialog>
  );
}

/** Small helper for one-click actions that need a toast and a refresh. */
export function useAction() {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  async function run(key: string, fn: () => Promise<unknown>, success: string, after?: () => void) {
    setBusy(key);
    try { await fn(); toast.success(success); after?.(); }
    catch (e) { if (!(e instanceof ApiError && e.code === 'REAUTH_REQUIRED')) toast.error(errorMessage(e)); }
    finally { setBusy(null); }
  }
  return { busy, run };
}

export function SectionCard({ title, description, action, children, className }: { title: string; description?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <Card className={className}>
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-5 py-4">
        <div><h2 className="text-base font-bold">{title}</h2>{description && <p className="mt-0.5 text-sm text-ink-soft">{description}</p>}</div>
        {action}
      </div>
      {children}
    </Card>
  );
}
