'use client';

import { History, ShieldCheck, Ticket } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { PageHeader } from '@/components/dashboard/page-header';
import { Pagination } from '@/components/dashboard/pagination';
import { Badge, Card, EmptyState, ErrorState, Skeleton } from '@/components/ui/primitives';
import { useDateFormat } from '@/hooks/use-date-format';
import { useFetch } from '@/hooks/use-fetch';
import { useActivityLabel, SECURITY_ACTIONS } from '@/lib/activity-labels';
import { cn } from '@/lib/utils';
import { describeDevice } from '@/lib/device';
import { activityService } from '@/services/activity';

const LIMIT = 15;

export function ActivityView() {
  const t = useTranslations('dash.activity');
  const fmt = useDateFormat();
  const activityLabel = useActivityLabel();
  const [page, setPage] = useState(1);
  const { data, error, loading, reload } = useFetch(() => activityService.list(page, LIMIT), [page]);

  return (
    <>
      <PageHeader title={t('title')} description={t('description')} />
      <Card>
        {loading && !data ? <div className="space-y-3 p-5"><Skeleton className="h-14" /><Skeleton className="h-14" /><Skeleton className="h-14" /></div>
          : error && !data ? <ErrorState message={error} onRetry={reload} />
          : data && data.items.length === 0 ? <EmptyState icon={<History className="size-7" aria-hidden />} title={t('empty')}>{t('emptyBody')}</EmptyState>
          : (
            <>
              <ul className="divide-y divide-line">
                {data?.items.map((a) => {
                  const security = SECURITY_ACTIONS.has(a.action);
                  return (
                    <li key={a.id} className="flex items-start gap-4 px-5 py-4 sm:px-6">
                      <span className={cn('mt-0.5 grid size-10 shrink-0 place-items-center rounded-xl', security ? 'bg-marigold-300/40 text-[#7a5200]' : 'bg-blue-50 text-blue-600')}>
                        {security ? <ShieldCheck className="size-5" aria-hidden /> : <Ticket className="size-5" aria-hidden />}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="flex flex-wrap items-center gap-2 font-semibold">{activityLabel(a.action)}{security && <Badge tone="marigold">{t('security')}</Badge>}</p>
                        <p className="mt-0.5 text-sm text-ink-muted">{describeDevice(a.userAgent)}{a.ipAddress ? `, IP ${a.ipAddress}` : ''}</p>
                      </div>
                      <time dateTime={a.createdAt} className="shrink-0 text-right text-xs text-ink-muted">{fmt.dateTime(a.createdAt)}</time>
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
