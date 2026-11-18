import { Loader2 } from 'lucide-react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cn } from '@/lib/utils';

export type ButtonVariant = 'primary' | 'accent' | 'secondary' | 'ghost' | 'danger' | 'dangerOutline';
export type ButtonSize = 'sm' | 'md' | 'lg';

const base =
  'inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-[0.7rem] font-semibold transition-[background-color,color,border-color,box-shadow,transform] duration-150 active:translate-y-px disabled:pointer-events-none disabled:opacity-55';

const variants: Record<ButtonVariant, string> = {
  primary: 'bg-blue-600 text-white shadow-[0_1px_0_rgb(255_255_255/0.18)_inset,0_6px_14px_-8px_var(--color-blue-800)] hover:bg-blue-700',
  accent: 'bg-marigold-400 text-indigo-deep shadow-[0_1px_0_rgb(255_255_255/0.4)_inset] hover:bg-marigold-300',
  secondary: 'border border-line-strong bg-white text-indigo-ink hover:border-blue-300 hover:bg-blue-50',
  ghost: 'text-indigo-ink hover:bg-paper-deep',
  danger: 'bg-coral-500 text-white hover:bg-coral-700',
  dangerOutline: 'border border-coral-500/40 bg-white text-coral-700 hover:bg-coral-50',
};

const sizes: Record<ButtonSize, string> = {
  sm: 'h-9 px-3.5 text-sm',
  md: 'h-11 px-5 text-[0.95rem]',
  lg: 'h-[3.25rem] px-7 text-base',
};

/** Shared class builder so <Link> and <a> can look exactly like buttons. */
export const buttonStyles = (variant: ButtonVariant = 'primary', size: ButtonSize = 'md', className?: string) =>
  cn(base, variants[variant], sizes[size], className);

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  leadingIcon?: ReactNode;
}

export function Button({ variant = 'primary', size = 'md', loading, leadingIcon, className, children, disabled, type = 'button', ...rest }: Props) {
  return (
    <button type={type} className={buttonStyles(variant, size, className)} disabled={disabled || loading} aria-busy={loading || undefined} {...rest}>
      {loading ? <Loader2 className="size-4 animate-spin" aria-hidden /> : leadingIcon}
      {children}
    </button>
  );
}
