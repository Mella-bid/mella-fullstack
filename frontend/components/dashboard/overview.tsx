'use client';

import { ArrowRight, Bell, Check, Gavel, ShieldCheck, Ticket } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import { localizePath } from '@/i18n/routing';
import { Badge, Card, CardHeader, EmptyState, ErrorState, Skeleton, Avatar } from '@/components/ui/primitives';
import { useAuth } from '@/hooks/use-auth';
import { useDateFormat } from '@/hooks/use-date-format';
import { useFetch } from '@/hooks/use-fetch';
import { useActivityLabel, SECURITY_ACTIONS } from '@/lib/activity-labels';
import { registrationBadgeStatus } from '@/lib/format';
import { cn, firstName } from '@/lib/utils';
import { activityService } from '@/services/activity';
import { notificationsService } from '@/services/notifications';
import { auctionsService } from '@/services/auctions';
import { StatusBadge } from '@/components/ui/status';

export function Overview() {
  const t = useTranslations('dash.overview');
  const locale = useLocale();
  const fmt = useDateFormat();
  const activityLabel = useActivityLabel();
  const { user } = useAuth();
  const activity = useFetch(() => activityService.list(1, 5));
  const notes = useFetch(() => notificationsService.list(1, 3, locale), [locale]);
  const regs = useFetch(() => auctionsService.myRegistrations());
  if (!user) return null;

  const checklist = [
    { done: !!user.avatarUrl, label: t('checkPicture'), href: '/dashboard/settings/profile' },
    { done: user.emailVerified, label: t('checkEmail'), href: '/dashboard/settings/profile' },
    { done: !!user.telegramLinked, label: t('checkTelegram'), href: '/dashboard/settings/profile' },
    { done: true, label: t('checkPassword'), href: '/dashboard/settings/security' },
  ];
  const doneCount = checklist.filter((c) => c.done).length;

  // A sign-in within minutes of creating the account is the first visit, not a return.
  const isNew = !user.lastLoginAt || new Date(user.lastLoginAt).getTime() - new Date(user.createdAt).getTime() < 10 * 60_000;
  return (
    <div className="space-y-6">
      <section className="relative overflow-hidden rounded-[1.4rem] bg-blue-600 p-6 text-white sm:p-9" aria-labelledby="welcome-title">
        <span aria-hidden className="font-ethiopic pointer-events-none absolute -right-4 -top-10 select-none text-[13rem] font-black leading-none text-blue-500/70">መላ</span>
        <div className="relative">
          <h1 id="welcome-title" className="display-wide text-3xl font-extrabold leading-tight sm:text-4xl">{t(isNew ? 'welcomeNew' : 'welcome', { name: firstName(user.fullName) })}</h1>
          <p className="mt-2 max-w-lg text-blue-100">
            {user.lastLoginAt && !isNew ? t('lastSignIn', { date: fmt.dateTime(user.lastLoginAt) }) : t('ready')} {t('browse')}
          </p>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
        <Card>
          <CardHeader title={t('profileSummary')} action={<Link href="/dashboard/settings/profile" className="text-sm font-semibold text-blue-700 hover:underline">{t('editProfile')}</Link>} />
          <div className="p-5 sm:p-6">
            <div className="flex items-center gap-4">
              <Avatar name={user.fullName} src={user.avatarUrl} size={64} />
              <div className="min-w-0">
                <p className="truncate font-display text-xl font-bold">{user.fullName}</p>
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <Badge tone={user.status === 'ACTIVE' ? 'leaf' : 'coral'}><span className="size-1.5 rounded-full bg-current" aria-hidden />{user.status === 'ACTIVE' ? t('accountActive') : user.status.toLowerCase()}</Badge>
                  <span className="text-xs text-ink-muted">{t('memberSince', { date: fmt.date(user.createdAt) })}</span>
                </div>
              </div>
            </div>
            <dl className="mt-6 grid gap-4 text-sm sm:grid-cols-2">
              <div><dt className="text-ink-muted">{t('email')}</dt><dd className="mt-0.5 break-words font-semibold [overflow-wrap:anywhere]">{user.email}</dd></div>
              <div><dt className="text-ink-muted">{t('phone')}</dt><dd className="mt-0.5 font-semibold tabular">{user.phone}</dd></div>
              <div><dt className="text-ink-muted">Telegram</dt><dd className="mt-0.5 font-semibold">{user.telegramLinked ? (user.telegramUsername ? `@${user.telegramUsername}` : t('linked')) : <span className="font-normal text-ink-muted">{t('notLinked')}</span>}</dd></div>
              <div><dt className="text-ink-muted">{t('passwordChanged')}</dt><dd className="mt-0.5 font-semibold">{fmt.date(user.passwordChangedAt)}</dd></div>
            </dl>
          </div>
        </Card>

        <Card>
          <CardHeader title={t('getSetUp')} description={t('doneOf', { done: doneCount, total: checklist.length })} />
          <ul className="divide-y divide-line">
            {checklist.map((c) => (
              <li key={c.label}>
                <Link href={c.href} className="flex items-center gap-3 px-5 py-3.5 hover:bg-paper sm:px-6">
                  <span className={cn('grid size-6 place-items-center rounded-full border-2', c.done ? 'border-leaf-500 bg-leaf-500 text-white' : 'border-line-strong')}>{c.done && <Check className="size-3.5" aria-hidden />}</span>
                  <span className={cn('flex-1 text-[0.95rem] font-medium', c.done && 'text-ink-muted line-through')}>{c.label}</span>
                  {!c.done && <ArrowRight className="size-4 text-ink-muted" aria-hidden />}
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <Card>
        <CardHeader title={t('yourAuctions')} action={<Link href="/dashboard/auctions" className="text-sm font-semibold text-blue-700 hover:underline">{regs.data?.length ? t('viewAll') : t('browseAuctions')}</Link>} />
        {regs.loading && !regs.data ? <div className="p-5"><Skeleton className="h-14" /></div>
          : !regs.data?.length ? (
            <EmptyState icon={<Gavel className="size-7" aria-hidden />} title={t('noAuctions')}>
              {t('noAuctionsBody')}
            </EmptyState>
          ) : (
            <ul className="divide-y divide-line">
              {regs.data.slice(0, 4).map((r) => (
                <li key={r.id}>
                  <Link href={localizePath(`/auctions/${r.auction.id}`, locale)} className="flex items-center gap-3 px-5 py-3.5 hover:bg-paper sm:px-6">
                    <span className="min-w-0 flex-1 truncate font-semibold">{r.auction.title}</span>
                    <StatusBadge status={registrationBadgeStatus(r)} />
                    <ArrowRight className="size-4 text-ink-muted" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          )}
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title={t('recentActivity')} action={<Link href="/dashboard/activity" className="text-sm font-semibold text-blue-700 hover:underline">{t('viewAll')}</Link>} />
          {activity.loading && !activity.data ? <div className="space-y-3 p-5"><Skeleton className="h-10" /><Skeleton className="h-10" /><Skeleton className="h-10" /></div>
            : activity.error && !activity.data ? <ErrorState message={activity.error} onRetry={activity.reload} />
            : activity.data && activity.data.items.length === 0 ? <EmptyState icon={<Ticket className="size-7" aria-hidden />} title={t('nothingYet')}>{t('nothingYetBody')}</EmptyState>
            : (
              <ul className="divide-y divide-line">
                {activity.data?.items.map((a) => (
                  <li key={a.id} className="flex items-center gap-3 px-5 py-3 sm:px-6">
                    <span className={cn('grid size-8 shrink-0 place-items-center rounded-lg', SECURITY_ACTIONS.has(a.action) ? 'bg-marigold-300/40 text-[#7a5200]' : 'bg-blue-50 text-blue-600')}>
                      {SECURITY_ACTIONS.has(a.action) ? <ShieldCheck className="size-4" aria-hidden /> : <Ticket className="size-4" aria-hidden />}
                    </span>
                    <p className="min-w-0 flex-1 truncate text-sm font-medium">{activityLabel(a.action)}</p>
                    <time dateTime={a.createdAt} className="shrink-0 text-xs text-ink-muted" suppressHydrationWarning>{fmt.timeAgo(a.createdAt)}</time>
                  </li>
                ))}
              </ul>
            )}
        </Card>

        <Card>
          <CardHeader title={t('notifications')} description={notes.data ? t('unread', { count: notes.data.unreadCount }) : undefined} action={<Link href="/dashboard/notifications" className="text-sm font-semibold text-blue-700 hover:underline">{t('openInbox')}</Link>} />
          {notes.loading && !notes.data ? <div className="space-y-3 p-5"><Skeleton className="h-12" /><Skeleton className="h-12" /></div>
            : notes.error && !notes.data ? <ErrorState message={notes.error} onRetry={notes.reload} />
            : notes.data && notes.data.items.length === 0 ? <EmptyState icon={<Bell className="size-7" aria-hidden />} title={t('caughtUp')}>{t('caughtUpBody')}</EmptyState>
            : (
              <ul className="divide-y divide-line">
                {notes.data?.items.map((n) => {
                  return (
                    <li key={n.id} className="px-5 py-3.5 sm:px-6">
                      <div className="flex items-center gap-2">
                        {!n.readAt && <span className="size-2 shrink-0 rounded-full bg-coral-500" aria-label={t('unreadOne')} />}
                        <p className="truncate text-sm font-bold">{n.title}</p>
                      </div>
                      <p className="mt-0.5 line-clamp-2 text-sm text-ink-soft">{n.body}</p>
                    </li>
                  );
                })}
              </ul>
            )}
        </Card>
      </div>
    </div>
  );
}
