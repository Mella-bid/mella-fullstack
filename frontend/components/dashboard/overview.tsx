'use client';

import { ArrowRight, Bell, Check, Gavel, ShieldCheck, Ticket } from 'lucide-react';
import Link from 'next/link';
import { Badge, Card, CardHeader, EmptyState, ErrorState, Skeleton, Avatar } from '@/components/ui/primitives';
import { useAuth } from '@/hooks/use-auth';
import { useFetch } from '@/hooks/use-fetch';
import { activityLabel, SECURITY_ACTIONS } from '@/lib/activity-labels';
import { cn, firstName, formatDate, timeAgo } from '@/lib/utils';
import { activityService } from '@/services/activity';
import { notificationsService } from '@/services/notifications';
import { auctionsService } from '@/services/auctions';
import { StatusBadge } from '@/components/ui/status';

export function Overview() {
  const { user } = useAuth();
  const activity = useFetch(() => activityService.list(1, 5));
  const notes = useFetch(() => notificationsService.list(1, 3));
  const regs = useFetch(() => auctionsService.myRegistrations());
  if (!user) return null;

  const checklist = [
    { done: !!user.avatarUrl, label: 'Add a profile picture', href: '/dashboard/settings/profile' },
    { done: user.emailVerified, label: 'Verify your email', href: '/dashboard/settings/profile' },
    { done: !!user.telegramLinked, label: 'Link your Telegram account', href: '/dashboard/settings/profile' },
    { done: true, label: 'Create a strong password', href: '/dashboard/settings/security' },
  ];
  const doneCount = checklist.filter((c) => c.done).length;

  return (
    <div className="space-y-6">
      <section className="relative overflow-hidden rounded-[1.4rem] bg-blue-600 p-6 text-white sm:p-9" aria-labelledby="welcome-title">
        <span aria-hidden className="font-ethiopic pointer-events-none absolute -right-4 -top-10 select-none text-[13rem] font-black leading-none text-blue-500/70">መላ</span>
        <div className="relative">
          <h1 id="welcome-title" className="display-wide text-3xl font-extrabold leading-tight sm:text-4xl">Welcome back, {firstName(user.fullName)}</h1>
          <p className="mt-2 max-w-lg text-blue-100">
            {user.lastLoginAt ? `Your last sign-in before this was on ${formatDate(user.lastLoginAt, true)}.` : 'Your account is ready.'} Browse the open auctions or check on the ones you have joined.
          </p>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
        <Card>
          <CardHeader title="Profile summary" action={<Link href="/dashboard/settings/profile" className="text-sm font-semibold text-blue-700 hover:underline">Edit profile</Link>} />
          <div className="p-5 sm:p-6">
            <div className="flex items-center gap-4">
              <Avatar name={user.fullName} src={user.avatarUrl} size={64} />
              <div className="min-w-0">
                <p className="truncate font-display text-xl font-bold">{user.fullName}</p>
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <Badge tone={user.status === 'ACTIVE' ? 'leaf' : 'coral'}><span className="size-1.5 rounded-full bg-current" aria-hidden />{user.status === 'ACTIVE' ? 'Account active' : user.status.toLowerCase()}</Badge>
                  <span className="text-xs text-ink-muted">Member since {formatDate(user.createdAt)}</span>
                </div>
              </div>
            </div>
            <dl className="mt-6 grid gap-4 text-sm sm:grid-cols-2">
              <div><dt className="text-ink-muted">Email</dt><dd className="mt-0.5 break-all font-semibold">{user.email}</dd></div>
              <div><dt className="text-ink-muted">Phone</dt><dd className="mt-0.5 font-semibold tabular">{user.phone}</dd></div>
              <div><dt className="text-ink-muted">Telegram</dt><dd className="mt-0.5 font-semibold">{user.telegramLinked ? (user.telegramUsername ? `@${user.telegramUsername}` : 'Linked') : <span className="font-normal text-ink-muted">Not linked</span>}</dd></div>
              <div><dt className="text-ink-muted">Password last changed</dt><dd className="mt-0.5 font-semibold">{formatDate(user.passwordChangedAt)}</dd></div>
            </dl>
          </div>
        </Card>

        <Card>
          <CardHeader title="Get set up" description={`${doneCount} of ${checklist.length} done`} />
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
        <CardHeader title="Your auctions" action={<Link href="/dashboard/auctions" className="text-sm font-semibold text-blue-700 hover:underline">{regs.data?.length ? 'View all' : 'Browse auctions'}</Link>} />
        {regs.loading && !regs.data ? <div className="p-5"><Skeleton className="h-14" /></div>
          : !regs.data?.length ? (
            <EmptyState icon={<Gavel className="size-7" aria-hidden />} title="No auctions yet">
              Register for a lot, pay its fee through Telebirr and bid once you are approved.
            </EmptyState>
          ) : (
            <ul className="divide-y divide-line">
              {regs.data.slice(0, 4).map((r) => (
                <li key={r.id}>
                  <Link href={`/dashboard/auctions/${r.auction.id}`} className="flex items-center gap-3 px-5 py-3.5 hover:bg-paper sm:px-6">
                    <span className="min-w-0 flex-1 truncate font-semibold">{r.auction.title}</span>
                    <StatusBadge status={r.status} />
                    <ArrowRight className="size-4 text-ink-muted" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          )}
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Recent activity" action={<Link href="/dashboard/activity" className="text-sm font-semibold text-blue-700 hover:underline">View all</Link>} />
          {activity.loading && !activity.data ? <div className="space-y-3 p-5"><Skeleton className="h-10" /><Skeleton className="h-10" /><Skeleton className="h-10" /></div>
            : activity.error && !activity.data ? <ErrorState message={activity.error} onRetry={activity.reload} />
            : activity.data && activity.data.items.length === 0 ? <EmptyState icon={<Ticket className="size-7" aria-hidden />} title="Nothing yet">Your sign-ins and account changes will appear here.</EmptyState>
            : (
              <ul className="divide-y divide-line">
                {activity.data?.items.map((a) => (
                  <li key={a.id} className="flex items-center gap-3 px-5 py-3 sm:px-6">
                    <span className={cn('grid size-8 shrink-0 place-items-center rounded-lg', SECURITY_ACTIONS.has(a.action) ? 'bg-marigold-300/40 text-[#7a5200]' : 'bg-blue-50 text-blue-600')}>
                      {SECURITY_ACTIONS.has(a.action) ? <ShieldCheck className="size-4" aria-hidden /> : <Ticket className="size-4" aria-hidden />}
                    </span>
                    <p className="min-w-0 flex-1 truncate text-sm font-medium">{activityLabel(a.action)}</p>
                    <time dateTime={a.createdAt} className="shrink-0 text-xs text-ink-muted">{timeAgo(a.createdAt)}</time>
                  </li>
                ))}
              </ul>
            )}
        </Card>

        <Card>
          <CardHeader title="Notifications" description={notes.data ? `${notes.data.unreadCount} unread` : undefined} action={<Link href="/dashboard/notifications" className="text-sm font-semibold text-blue-700 hover:underline">Open inbox</Link>} />
          {notes.loading && !notes.data ? <div className="space-y-3 p-5"><Skeleton className="h-12" /><Skeleton className="h-12" /></div>
            : notes.error && !notes.data ? <ErrorState message={notes.error} onRetry={notes.reload} />
            : notes.data && notes.data.items.length === 0 ? <EmptyState icon={<Bell className="size-7" aria-hidden />} title="You’re all caught up">New messages from Mella will show up here.</EmptyState>
            : (
              <ul className="divide-y divide-line">
                {notes.data?.items.map((n) => (
                  <li key={n.id} className="px-5 py-3.5 sm:px-6">
                    <div className="flex items-center gap-2">
                      {!n.readAt && <span className="size-2 shrink-0 rounded-full bg-coral-500" aria-label="Unread" />}
                      <p className="truncate text-sm font-bold">{n.title}</p>
                    </div>
                    <p className="mt-0.5 line-clamp-2 text-sm text-ink-soft">{n.body}</p>
                  </li>
                ))}
              </ul>
            )}
        </Card>
      </div>
    </div>
  );
}
