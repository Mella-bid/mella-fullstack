'use client';

import { useTranslations } from 'next-intl';
import { forwardRef, useId, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { useErrorText } from '@/hooks/use-error-text';
import { cn } from '@/lib/utils';

const control =
  'block w-full rounded-[0.7rem] border bg-white px-3.5 text-[0.97rem] text-indigo-ink placeholder:text-ink-muted/70 transition-colors focus:border-blue-500 focus:outline-none focus:ring-4 focus:ring-blue-500/15 disabled:bg-paper disabled:text-ink-muted';

function Shell({ id, label, error: rawError, hint, optional, children }: { id: string; label: string; error?: string; hint?: ReactNode; optional?: boolean; children: ReactNode }) {
  const t = useTranslations('common');
  const error = useErrorText()(rawError);
  return (
    <div className="w-full">
      <div className="mb-1.5 flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-sm font-semibold text-indigo-ink">{label}</label>
        {optional && <span className="text-xs text-ink-muted">{t('optional')}</span>}
      </div>
      {children}
      {hint && !error && <p id={`${id}-hint`} className="mt-1.5 text-[0.82rem] text-ink-muted">{hint}</p>}
      {error && <p id={`${id}-error`} role="alert" className="mt-1.5 text-[0.85rem] font-medium text-coral-700">{error}</p>}
    </div>
  );
}

interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> { label: string; error?: string; hint?: ReactNode; optional?: boolean; options: { value: string; label: string }[]; placeholder?: string }

export const SelectField = forwardRef<HTMLSelectElement, SelectProps>(function SelectField({ label, error, hint, optional, options, placeholder, className, id, ...rest }, ref) {
  const auto = useId();
  const sid = id ?? auto;
  return (
    <Shell id={sid} label={label} error={error} hint={hint} optional={optional}>
      <select ref={ref} id={sid} aria-invalid={error ? true : undefined} aria-describedby={error ? `${sid}-error` : hint ? `${sid}-hint` : undefined}
        className={cn(control, 'h-11 pr-9', error ? 'border-coral-500' : 'border-line-strong hover:border-blue-300', className)} {...rest}>
        {placeholder !== undefined && <option value="">{placeholder}</option>}
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </Shell>
  );
});

interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> { label: string; error?: string; hint?: ReactNode; optional?: boolean }

export const TextareaField = forwardRef<HTMLTextAreaElement, TextareaProps>(function TextareaField({ label, error, hint, optional, className, id, rows = 3, ...rest }, ref) {
  const auto = useId();
  const tid = id ?? auto;
  return (
    <Shell id={tid} label={label} error={error} hint={hint} optional={optional}>
      <textarea ref={ref} id={tid} rows={rows} aria-invalid={error ? true : undefined} aria-describedby={error ? `${tid}-error` : hint ? `${tid}-hint` : undefined}
        className={cn(control, 'py-2.5 leading-relaxed', error ? 'border-coral-500' : 'border-line-strong hover:border-blue-300', className)} {...rest} />
    </Shell>
  );
});

/** Compact filter select for table toolbars. */
export function FilterSelect({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[] }) {
  const id = useId();
  return (
    <div className="flex min-w-0 basis-[calc(50%-0.25rem)] items-center gap-2 sm:basis-auto">
      <label htmlFor={id} className="sr-only">{label}</label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} title={label} className="h-9 w-full min-w-0 rounded-lg border border-line-strong bg-white px-3 pr-8 text-sm font-medium text-indigo-ink hover:border-blue-300 focus:border-blue-500 focus:outline-none focus:ring-4 focus:ring-blue-500/15 sm:w-auto">
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </div>
  );
}

export function Tabs<T extends string>({ value, onChange, tabs, label }: { value: T; onChange: (v: T) => void; tabs: { value: T; label: string; count?: number }[]; label: string }) {
  return (
    <div role="tablist" aria-label={label} className="-mx-4 flex gap-1 overflow-x-auto overflow-y-hidden border-b border-line px-4 no-scrollbar sm:mx-0 sm:px-0">
      {tabs.map((t) => (
        <button key={t.value} type="button" role="tab" aria-selected={value === t.value} onClick={() => onChange(t.value)}
          className={cn('-mb-px flex shrink-0 items-center gap-2 border-b-[3px] px-4 py-2.5 text-[0.93rem] font-semibold transition-colors', value === t.value ? 'border-blue-600 text-blue-800' : 'border-transparent text-ink-soft hover:text-indigo-ink')}>
          {t.label}
          {t.count !== undefined && t.count > 0 && <span className="rounded-full bg-paper-deep px-1.5 text-xs tabular">{t.count}</span>}
        </button>
      ))}
    </div>
  );
}
