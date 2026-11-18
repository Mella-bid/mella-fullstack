'use client';

import { Laptop, LogOut, Smartphone } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Badge, Card, CardHeader, EmptyState, ErrorState, Skeleton } from '@/components/ui/primitives';
import { useFetch } from '@/hooks/use-fetch';
import { useToast } from '@/hooks/use-toast';
import { errorMessage } from '@/lib/forms';
import { formatDate, timeAgo } from '@/lib/utils';
import { sessionsService } from '@/services/sessions';
import type { SessionInfo } from '@/types';

export function SessionsSettings() {
  const { data, error, loading, reload } = useFetch(() => sessionsService.list());
  const toast = useToast();
  const [target, setTarget] = useState<SessionInfo | null>(null);
  const [confirmAll, setConfirmAll] = useState(false);
  const [busy, setBusy] = useState(false);

  const others = data?.filter((s) => !s.current) ?? [];

  async function revokeOne() {
    if (!target) return;
    setBusy(true);
    try { await sessionsService.revoke(target.id); toast.success('Device signed out.'); setTarget(null); await reload(); }
    catch (e) { toast.error(errorMessage(e)); }
    finally { setBusy(false); }
  }

  async function revokeAll() {
    setBusy(true);
    try {
      const r = await sessionsService.revokeOthers();
      toast.success(`${r.revoked} device${r.revoked === 1 ? '' : 's'} signed out.`);
      setConfirmAll(false); await reload();
    } catch (e) { toast.error(errorMessage(e)); }
    finally { setBusy(false); }
  }

  return (
    <>
      <Card>
        <CardHeader
          title="Where you’re signed in"
          description="If you don’t recognise a device, sign it out and change your password."
          action={others.length > 0 && <Button variant="dangerOutline" size="sm" onClick={() => setConfirmAll(true)} leadingIcon={<LogOut className="size-4" aria-hidden />}>Sign out all other devices</Button>}
        />
        {loading && !data ? <div className="space-y-3 p-5"><Skeleton className="h-16" /><Skeleton className="h-16" /></div>
          : error && !data ? <ErrorState message={error} onRetry={reload} />
          : data && data.length === 0 ? <EmptyState icon={<Laptop className="size-7" aria-hidden />} title="No active sessions">Sign in again to see devices here.</EmptyState>
          : (
            <ul className="divide-y divide-line">
              {data?.map((s) => {
                const mobile = /Android|iOS/.test(s.deviceLabel ?? '');
                const Icon = mobile ? Smartphone : Laptop;
                return (
                  <li key={s.id} className="flex flex-wrap items-center gap-4 px-5 py-4 sm:px-6">
                    <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-blue-50 text-blue-600"><Icon className="size-5" aria-hidden /></span>
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-2 font-semibold">{s.deviceLabel ?? 'Unknown device'}{s.current && <Badge tone="leaf">This device</Badge>}</p>
                      <p className="mt-0.5 text-sm text-ink-muted">
                        Active {timeAgo(s.lastUsedAt)}, signed in {formatDate(s.createdAt)}{s.ipAddress ? `, IP ${s.ipAddress}` : ''}
                      </p>
                    </div>
                    {!s.current && <Button variant="secondary" size="sm" onClick={() => setTarget(s)}>Sign out</Button>}
                  </li>
                );
              })}
            </ul>
          )}
      </Card>

      <Dialog open={!!target} onClose={() => setTarget(null)} title="Sign out this device?">
        <p className="text-sm text-ink-soft">{target?.deviceLabel ?? 'This device'} will be signed out right away and will need to sign in again.</p>
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setTarget(null)}>Cancel</Button>
          <Button variant="danger" onClick={revokeOne} loading={busy}>Sign out device</Button>
        </div>
      </Dialog>

      <Dialog open={confirmAll} onClose={() => setConfirmAll(false)} title="Sign out all other devices?">
        <p className="text-sm text-ink-soft">{others.length} other device{others.length === 1 ? '' : 's'} will be signed out. You will stay signed in here.</p>
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setConfirmAll(false)}>Cancel</Button>
          <Button variant="danger" onClick={revokeAll} loading={busy}>Sign out other devices</Button>
        </div>
      </Dialog>
    </>
  );
}
