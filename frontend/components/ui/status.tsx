import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { Badge } from '@/components/ui/primitives';
import { useDateFormat } from '@/hooks/use-date-format';
import { statusInfo } from '@/lib/format';
import { cn } from '@/lib/utils';

type StatusContext = 'payment' | 'refund' | 'approval' | 'task';

/** Status wording in the reader's language: context-specific first ("APPROVED" reads "Verified" for a payment). */
export function useStatusLabel() {
  const t = useTranslations('status');
  return (status: string, context?: StatusContext) => {
    const key = context && t.has(`context.${context}.${status}` as never) ? `context.${context}.${status}` : status;
    return t.has(key as never) ? t(key as never) : statusInfo(status, context).label;
  };
}

/** Labels for small enums (payment category, condition, priority…) under status.<group>.<VALUE>. */
export function useEnumLabel() {
  const t = useTranslations('status');
  return (group: 'paymentCategory' | 'priority' | 'level' | 'outcome', value: string | null | undefined) => {
    if (!value) return '';
    const key = `${group}.${value}`;
    return t.has(key as never) ? t(key as never) : value.replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase());
  };
}

export function StatusBadge({ status, context, className }: { status: string; context?: StatusContext; className?: string }) {
  const label = useStatusLabel();
  const s = statusInfo(status, context);
  return <Badge tone={s.tone} className={className}><span className="size-1.5 shrink-0 rounded-full bg-current" aria-hidden />{label(status, context)}</Badge>;
}

/** Numeric tile for dashboards. */
export function StatTile({ label, value, hint, tone = 'neutral', href, icon }: { label: string; value: ReactNode; hint?: ReactNode; tone?: 'neutral' | 'alert' | 'good'; href?: string; icon?: ReactNode }) {
  const body = (
    <>
      <div className="flex items-start justify-between gap-3">
        <p className="text-[0.82rem] font-semibold leading-snug text-ink-soft sm:text-sm">{label}</p>
        {icon && <span className={cn('hidden size-8 shrink-0 place-items-center rounded-lg sm:grid', tone === 'alert' ? 'bg-coral-50 text-coral-700' : tone === 'good' ? 'bg-leaf-50 text-leaf-700' : 'bg-blue-50 text-blue-600')}>{icon}</span>}
      </div>
      <p className="display-wide mt-2 font-display text-2xl font-extrabold tabular leading-none sm:text-3xl">{value}</p>
      {hint && <p className="mt-2 text-xs text-ink-muted">{hint}</p>}
    </>
  );
  const cls = 'block min-w-0 rounded-[1.1rem] border border-line bg-white p-4 transition-colors sm:p-5';
  return href ? <a href={href} className={cn(cls, 'hover:border-blue-300 hover:bg-blue-50/40')}>{body}</a> : <div className={cls}>{body}</div>;
}

/** Definition list row used by detail panels. */
export function Detail({ label, children, mono }: { label: string; children: ReactNode; mono?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">{label}</dt>
      <dd className={cn('mt-0.5 break-words font-semibold', mono && 'font-mono text-[0.92rem] tracking-tight')}>{children ?? '—'}</dd>
    </div>
  );
}

/** Vertical history list for payment/refund/task events. */
export function Timeline({ items }: { items: { id: string; title: string; note?: string | null; who?: string | null; when: string; tone?: 'neutral' | 'good' | 'bad' }[] }) {
  return (
    <ol className="relative space-y-5 border-l-2 border-line pl-5">
      {items.map((e) => (
        <li key={e.id} className="relative">
          <span aria-hidden className={cn('absolute -left-[1.72rem] top-1 size-3 rounded-full ring-4 ring-white', e.tone === 'good' ? 'bg-leaf-500' : e.tone === 'bad' ? 'bg-coral-500' : 'bg-blue-600')} />
          <p className="text-sm font-bold">{e.title}</p>
          <TimelineWhen who={e.who} when={e.when} />
          {e.note && <p className="mt-1 whitespace-pre-line rounded-lg bg-paper px-3 py-2 text-sm text-ink-soft">{e.note}</p>}
        </li>
      ))}
    </ol>
  );
}

function TimelineWhen({ who, when }: { who?: string | null; when: string }) {
  return <p className="text-xs text-ink-muted">{who ? `${who} · ` : ''}<LocalDateTime iso={when} /></p>;
}

/** Date and time in the reader's language (see hooks/use-date-format.ts). */
function LocalDateTime({ iso }: { iso: string }) {
  const fmt = useDateFormat();
  return <>{fmt.dateTime(iso)}</>;
}
