'use client';

import { Bell, CheckCheck, Gavel, Receipt, RotateCcw, ShieldAlert, Sparkles, UserRound } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { PageHeader } from '@/components/dashboard/page-header';
import { Pagination } from '@/components/dashboard/pagination';
import { NOTIFICATIONS_CHANGED } from '@/components/dashboard/shell';
import { Button } from '@/components/ui/button';
import { Card, EmptyState, ErrorState, Skeleton } from '@/components/ui/primitives';
import { useDateFormat } from '@/hooks/use-date-format';
import { useToast } from '@/hooks/use-toast';
import { useFetch } from '@/hooks/use-fetch';
import { errorMessage } from '@/lib/forms';
import { useNotificationText } from '@/lib/notification-text';
import { cn } from '@/lib/utils';
import { notificationsService } from '@/services/notifications';
import type { NotificationItem } from '@/types';

const LIMIT = 10;
const ICONS = { WELCOME: Sparkles, SECURITY: ShieldAlert, ACCOUNT: UserRound, SYSTEM: Bell, AUCTION: Gavel, PAYMENT: Receipt, REFUND: RotateCcw } as const;

export function NotificationsView() {
  const t = useTranslations('dash.notifications');
  const fmt = useDateFormat();
  const noteText = useNotificationText();
  const [page, setPage] = useState(1);
  const { data, error, loading, reload } = useFetch(() => notificationsService.list(page, LIMIT), [page]);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const changed = () => window.dispatchEvent(new Event(NOTIFICATIONS_CHANGED));

  async function open(n: NotificationItem) {
    if (n.readAt) return;
    try { await notificationsService.markRead(n.id); await reload(); changed(); } catch (e) { toast.error(errorMessage(e)); }
  }

  async function markAll() {
    setBusy(true);
    try { await notificationsService.markAllRead(); await reload(); changed(); toast.success(t('allRead')); }
    catch (e) { toast.error(errorMessage(e)); }
    finally { setBusy(false); }
  }

  return (
    <>
      <PageHeader
        title={t('title')}
        description={t('description')}
        action={data && data.unreadCount > 0 ? <Button variant="secondary" size="sm" onClick={markAll} loading={busy} leadingIcon={<CheckCheck className="size-4" aria-hidden />}>{t('markAll')}</Button> : undefined}
      />
      <Card>
        {loading && !data ? <div className="space-y-3 p-5"><Skeleton className="h-16" /><Skeleton className="h-16" /><Skeleton className="h-16" /></div>
          : error && !data ? <ErrorState message={error} onRetry={reload} />
          : data && data.items.length === 0 ? <EmptyState icon={<Bell className="size-7" aria-hidden />} title={t('caughtUp')}>{t('caughtUpBody')}</EmptyState>
          : (
            <>
              <ul className="divide-y divide-line">
                {data?.items.map((n) => {
                  const Icon = ICONS[n.type] ?? Bell;
                  const text = noteText(n);
                  return (
                    <li key={n.id}>
                      <button type="button" onClick={() => open(n)} className={cn('flex w-full items-start gap-4 px-5 py-4 text-left transition-colors sm:px-6', n.readAt ? 'hover:bg-paper' : 'bg-blue-50/60 hover:bg-blue-50')} aria-label={n.readAt ? text.title : t('unreadLabel', { title: text.title })}>
                        <span className={cn('mt-0.5 grid size-10 shrink-0 place-items-center rounded-xl', n.type === 'SECURITY' ? 'bg-marigold-300/40 text-[#7a5200]' : 'bg-blue-100 text-blue-700')}><Icon className="size-5" aria-hidden /></span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-2">
                            {!n.readAt && <span className="size-2 shrink-0 rounded-full bg-coral-500" aria-hidden />}
                            <span className={cn('block truncate text-[0.97rem]', n.readAt ? 'font-semibold' : 'font-bold')}>{text.title}</span>
                          </span>
                          <span className="mt-0.5 block text-sm text-ink-soft">{text.body}</span>
                          <time dateTime={n.createdAt} className="mt-1 block text-xs text-ink-muted" suppressHydrationWarning>{fmt.timeAgo(n.createdAt)}</time>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              {data && <Pagination page={page} limit={LIMIT} total={data.total} onPage={setPage} />}
            </>
          )}
      </Card>
    </>
  );
}
