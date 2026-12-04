'use client';

import { Eye, EyeOff } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { forwardRef, useId, useState, type InputHTMLAttributes, type ReactNode } from 'react';
import { useErrorText } from '@/hooks/use-error-text';
import { cn } from '@/lib/utils';

interface FieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  error?: string;
  hint?: ReactNode;
  trailing?: ReactNode;
  optional?: boolean;
}

const inputBase =
  'block h-11 w-full rounded-[0.7rem] border bg-white px-3.5 text-[0.97rem] text-indigo-ink placeholder:text-ink-muted/70 transition-colors focus:border-blue-500 focus:outline-none focus:ring-4 focus:ring-blue-500/15 disabled:bg-paper disabled:text-ink-muted';

export const Field = forwardRef<HTMLInputElement, FieldProps>(function Field(
  { label, error: rawError, hint, trailing, optional, className, id, ...rest }, ref,
) {
  const t = useTranslations('common');
  const error = useErrorText()(rawError);
  const autoId = useId();
  const inputId = id ?? autoId;
  const hintId = `${inputId}-hint`;
  const errorId = `${inputId}-error`;
  const describedBy = [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(' ') || undefined;

  return (
    <div className="w-full">
      <div className="mb-1.5 flex items-baseline justify-between gap-3">
        <label htmlFor={inputId} className="text-sm font-semibold text-indigo-ink">{label}</label>
        {optional && <span className="text-xs text-ink-muted">{t('optional')}</span>}
      </div>
      <div className="relative">
        <input
          ref={ref}
          id={inputId}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={cn(inputBase, error ? 'border-coral-500 focus:border-coral-500 focus:ring-coral-500/15' : 'border-line-strong hover:border-blue-300', trailing ? 'pr-12' : null, className)}
          {...rest}
        />
        {trailing && <div className="absolute inset-y-0 right-1.5 flex items-center">{trailing}</div>}
      </div>
      {hint && !error && <p id={hintId} className="mt-1.5 text-[0.82rem] text-ink-muted">{hint}</p>}
      {error && <p id={errorId} role="alert" className="mt-1.5 text-[0.85rem] font-medium text-coral-700">{error}</p>}
    </div>
  );
});

export const PasswordField = forwardRef<HTMLInputElement, Omit<FieldProps, 'type' | 'trailing'>>(function PasswordField(props, ref) {
  const t = useTranslations('common');
  const [visible, setVisible] = useState(false);
  return (
    <Field
      ref={ref}
      {...props}
      type={visible ? 'text' : 'password'}
      trailing={
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          className="rounded-md p-2 text-ink-muted hover:bg-paper hover:text-indigo-ink"
          aria-label={t(visible ? 'hidePassword' : 'showPassword')}
          aria-pressed={visible}
        >
          {visible ? <EyeOff className="size-[1.1rem]" aria-hidden /> : <Eye className="size-[1.1rem]" aria-hidden />}
        </button>
      }
    />
  );
});

interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  label: ReactNode;
  error?: string;
}

export const Checkbox = forwardRef<HTMLInputElement, CheckboxProps>(function Checkbox({ label, error: rawError, className, id, ...rest }, ref) {
  const error = useErrorText()(rawError);
  const autoId = useId();
  const inputId = id ?? autoId;
  return (
    <div>
      <label htmlFor={inputId} className="flex cursor-pointer items-start gap-3 text-sm text-ink-soft">
        <input
          ref={ref}
          id={inputId}
          type="checkbox"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${inputId}-error` : undefined}
          className={cn('mt-0.5 size-[1.15rem] shrink-0 cursor-pointer rounded-[0.35rem] border-line-strong accent-blue-600', className)}
          {...rest}
        />
        <span>{label}</span>
      </label>
      {error && <p id={`${inputId}-error`} role="alert" className="mt-1.5 text-[0.85rem] font-medium text-coral-700">{error}</p>}
    </div>
  );
});
