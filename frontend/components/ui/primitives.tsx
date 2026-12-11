import { Loader2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { HTMLAttributes, ReactNode } from 'react';
import { cn, initials } from '@/lib/utils';

export function Card({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('rounded-[1.1rem] border border-line bg-white', className)} {...rest} />;
}

export function CardHeader({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
      <div>
        <h2 className="text-lg font-bold">{title}</h2>
        {description && <p className="mt-0.5 text-sm text-ink-soft">{description}</p>}
      </div>
      {action}
    </div>
  );
}

type Tone = 'neutral' | 'blue' | 'leaf' | 'coral' | 'marigold';
const tones: Record<Tone, string> = {
  neutral: 'bg-paper-deep text-ink-soft',
  blue: 'bg-blue-100 text-blue-800',
  leaf: 'bg-leaf-50 text-leaf-700',
  coral: 'bg-coral-50 text-coral-700',
  marigold: 'bg-marigold-300/40 text-[#7a5200]',
};

export function Badge({ tone = 'neutral', className, children }: { tone?: Tone; className?: string; children: ReactNode }) {
  return <span className={cn('inline-flex max-w-full items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold sm:whitespace-nowrap', tones[tone], className)}>{children}</span>;
}

export function Avatar({ name, src, size = 40, className }: { name: string; src?: string | null; size?: number; className?: string }) {
  const style = { width: size, height: size, fontSize: size * 0.38 };
  if (src) {
    // Plain <img>: the source is a private, cookie-authenticated API route, so it must not go through the image optimiser.
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt="" width={size} height={size} className={cn('shrink-0 rounded-full object-cover', className)} style={style} />;
  }
  return (
    <span aria-hidden style={style} className={cn('display-wide inline-flex shrink-0 items-center justify-center rounded-full bg-blue-600 font-display font-bold text-white', className)}>
      {initials(name)}
    </span>
  );
}

export function Spinner({ className, label }: { className?: string; label?: string }) {
  const t = useTranslations('common');
  return <Loader2 role="status" aria-label={label ?? t('loading')} className={cn('size-5 animate-spin text-blue-600', className)} />;
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn('animate-pulse rounded-lg bg-paper-deep', className)} />;
}

export function EmptyState({ icon, title, children }: { icon: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-12 text-center">
      <div className="mb-4 grid size-14 place-items-center rounded-2xl bg-blue-50 text-blue-600">{icon}</div>
      <h3 className="text-lg font-bold">{title}</h3>
      {children && <div className="mt-1.5 max-w-sm text-sm text-ink-soft">{children}</div>}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const t = useTranslations('common');
  return (
    <div role="alert" className="m-5 rounded-xl border border-coral-500/30 bg-coral-50 p-4 text-sm text-coral-700">
      <p className="font-semibold">{t('loadFailed')}</p>
      <p className="mt-0.5">{message}</p>
      {onRetry && <button type="button" onClick={onRetry} className="mt-2 font-semibold underline underline-offset-2">{t('tryAgain')}</button>}
    </div>
  );
}

export function FormAlert({ children }: { children: ReactNode }) {
  return <div role="alert" className="rounded-xl border border-coral-500/30 bg-coral-50 px-4 py-3 text-sm font-medium text-coral-700">{children}</div>;
}
