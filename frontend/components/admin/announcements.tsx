'use client';

import { CalendarClock, Megaphone, Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { AnnouncementBar } from '@/components/announcements/announcement-banner';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Checkbox } from '@/components/ui/field';
import { TextareaField } from '@/components/ui/form-controls';
import { Badge, Card, EmptyState, ErrorState, FormAlert, Skeleton } from '@/components/ui/primitives';
import { useFetch } from '@/hooks/use-fetch';
import { useToast } from '@/hooks/use-toast';
import { ApiError } from '@/lib/api';
import { announceChange, ANNOUNCEMENT_TYPES, type AdminAnnouncement, type AnnouncementType } from '@/lib/announcements';
import { errorMessage } from '@/lib/forms';
import { formatAddis, fromAddisInput, toAddisInput } from '@/lib/time';
import { cn } from '@/lib/utils';
import { adminService } from '@/services/admin';
import { AddisTimeField, type QuickPick } from './addis-time-field';
import { AdminHeader, Gate, useAction } from './ui';

const MAX = 280;

const TYPE_INFO: Record<AnnouncementType, { label: string; hint: string; swatch: string }> = {
  EMERGENCY: { label: 'Emergency', hint: 'Outages, payments down, urgent safety notices', swatch: 'bg-coral-700' },
  WARNING: { label: 'Warning', hint: 'Heavy traffic, delays, planned maintenance', swatch: 'bg-marigold-400' },
  INFO: { label: 'Information', hint: 'General news and reminders', swatch: 'bg-blue-700' },
  SUCCESS: { label: 'Success', hint: 'A problem is fixed, services are back', swatch: 'bg-leaf-700' },
};

const STATUS_BADGE = {
  LIVE: { tone: 'leaf', label: 'Live' },
  DRAFT: { tone: 'neutral', label: 'Draft' },
  EXPIRED: { tone: 'marigold', label: 'Ended' },
} as const;

/** "YYYY-MM-DDTHH:mm" in Addis Ababa time, `minutes` from now, rounded up to the next 5 minutes. */
function inMinutes(minutes: number) {
  const step = 5 * 60_000;
  return toAddisInput(new Date(Math.ceil((Date.now() + minutes * 60_000) / step) * step).toISOString());
}
const PICKS: QuickPick[] = [
  { label: 'In 1 hour', value: '' }, { label: 'In 3 hours', value: '' }, { label: 'In 12 hours', value: '' }, { label: 'In 1 day', value: '' }, { label: 'In 3 days', value: '' },
];
const pickValues = () => PICKS.map((p, i) => ({ ...p, value: inMinutes([60, 180, 720, 1440, 4320][i]) }));

interface Form { type: AnnouncementType; message: string; messageAm: string; expiresAt: string; publish: boolean }
const blank: Form = { type: 'INFO', message: '', messageAm: '', expiresAt: '', publish: true };

function AnnouncementForm({ editing, onClose, onSaved }: { editing: AdminAnnouncement | null; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [f, setF] = useState<Form>(() => editing
    ? { type: editing.type, message: editing.message, messageAm: editing.messageAm ?? '', expiresAt: toAddisInput(editing.expiresAt), publish: editing.isPublished }
    : blank);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((s) => ({ ...s, [k]: v }));

  async function save() {
    setErrors({}); setFormError(null);
    const local: Record<string, string> = {};
    if (f.message.trim().length < 5) local.message = 'Write at least 5 characters.';
    if (f.messageAm.trim() && f.messageAm.trim().length < 5) local.messageAm = 'Write at least 5 characters, or leave it empty.';
    const expiresAt = f.expiresAt ? fromAddisInput(f.expiresAt) ?? null : null;
    if (expiresAt && new Date(expiresAt).getTime() <= Date.now()) local.expiresAt = 'Choose a time in the future.';
    if (Object.keys(local).length) { setErrors(local); return; }

    setBusy(true);
    const body = { type: f.type, message: f.message.trim(), messageAm: f.messageAm.trim() || null, expiresAt };
    try {
      if (editing) {
        await adminService.updateAnnouncement(editing.id, body);
        toast.success(editing.isPublished ? 'Announcement updated. Open pages show the new wording.' : 'Draft saved.');
      } else {
        await adminService.createAnnouncement({ ...body, publish: f.publish });
        toast.success(f.publish ? 'Announcement published. It now shows across the site.' : 'Draft saved. Publish it when you are ready.');
      }
      announceChange();
      onSaved();
      onClose();
    } catch (e) {
      if (e instanceof ApiError && e.fieldErrors) setErrors(Object.fromEntries(Object.entries(e.fieldErrors).map(([k, v]) => [k, v[0]])));
      else if (!(e instanceof ApiError && e.code === 'REAUTH_REQUIRED')) setFormError(errorMessage(e));
    } finally { setBusy(false); }
  }

  return (
    <div className="space-y-5">
      {formError && <FormAlert>{formError}</FormAlert>}

      <fieldset>
        <legend className="mb-2 text-sm font-semibold">Type</legend>
        <div className="grid gap-2 sm:grid-cols-2" role="radiogroup">
          {ANNOUNCEMENT_TYPES.map((type) => {
            const on = f.type === type;
            return (
              <label key={type} className={cn('flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition-colors', on ? 'border-blue-600 bg-blue-50 ring-2 ring-blue-600/15' : 'border-line-strong hover:border-blue-300', 'has-[:focus-visible]:outline has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-blue-500')}>
                <input type="radio" name="announcement-type" value={type} checked={on} onChange={() => set('type', type)} aria-label={`${TYPE_INFO[type].label}: ${TYPE_INFO[type].hint}`} className="peer sr-only" />
                <span className={cn('mt-1 size-3 shrink-0 rounded-full', TYPE_INFO[type].swatch)} aria-hidden />
                <span><span className="block text-sm font-bold">{TYPE_INFO[type].label}</span><span className="block text-xs text-ink-muted">{TYPE_INFO[type].hint}</span></span>
              </label>
            );
          })}
        </div>
      </fieldset>

      <TextareaField label="Message" rows={3} maxLength={MAX} value={f.message} onChange={(e) => set('message', e.target.value)} error={errors.message}
        hint={`${f.message.length}/${MAX} · Keep it to one or two short sentences. Shown in English, and in Amharic when no translation is given.`} />
      <TextareaField label="Amharic message" optional rows={3} maxLength={MAX} value={f.messageAm} onChange={(e) => set('messageAm', e.target.value)} error={errors.messageAm}
        hint={`${f.messageAm.length}/${MAX} · Shown to people using Mella in Amharic.`} />
      <AddisTimeField label="Remove automatically at" optional value={f.expiresAt} onChange={(v) => set('expiresAt', v)} error={errors.expiresAt} picks={pickValues()} />
      {!editing && <Checkbox label="Publish now (otherwise it is saved as a draft)" checked={f.publish} onChange={(e) => set('publish', e.target.checked)} />}

      <div>
        <p className="mb-2 text-sm font-semibold">Preview</p>
        <div className="overflow-hidden rounded-xl border border-line">
          <AnnouncementBar type={f.type} message={f.message.trim() || 'Your message will appear here.'} onDismiss={() => undefined} className="[&>div]:px-4 sm:[&>div]:px-4" />
        </div>
      </div>

      <div className="flex flex-wrap justify-end gap-2 pt-1">
        <Button variant="secondary" onClick={onClose}>Cancel</Button>
        <Button onClick={save} loading={busy}>{editing ? 'Save changes' : f.publish ? 'Publish' : 'Save draft'}</Button>
      </div>
    </div>
  );
}

/** Staff page for the site-wide announcement banner. */
export function AnnouncementsView() {
  const { data, loading, error, reload } = useFetch(() => adminService.announcements(), []);
  const { busy, run } = useAction();
  const [form, setForm] = useState<{ open: boolean; editing: AdminAnnouncement | null }>({ open: false, editing: null });
  const [removing, setRemoving] = useState<AdminAnnouncement | null>(null);
  const after = () => { announceChange(); void reload(); };

  return (
    <Gate any={['announcements.manage']}>
      <AdminHeader eyebrow="Communications" title="Announcements"
        description="Short notices shown at the top of every customer page: outages, maintenance and important updates. Open pages pick up changes within 30 seconds; customers can dismiss a notice, and see it again if you change its wording."
        action={<Button leadingIcon={<Plus className="size-4" aria-hidden />} onClick={() => setForm({ open: true, editing: null })}>New announcement</Button>} />

      <Card>
        {loading && !data ? <div className="space-y-3 p-5"><Skeleton className="h-24" /><Skeleton className="h-24" /></div>
          : error && !data ? <ErrorState message={error} onRetry={reload} />
          : !data?.length ? (
            <EmptyState icon={<Megaphone className="size-7" aria-hidden />} title="No announcements yet">
              Publish one when customers need to know about an outage, maintenance or an important change.
            </EmptyState>
          ) : (
            <ul className="divide-y divide-line">
              {data.map((a) => {
                const badge = STATUS_BADGE[a.status];
                return (
                  <li key={a.id} className="space-y-3 p-4 sm:p-5">
                    <div className={cn('overflow-hidden rounded-xl', a.status !== 'LIVE' && 'opacity-70')}>
                      <AnnouncementBar type={a.type} message={a.message} className="[&>div]:px-4 sm:[&>div]:px-4" />
                    </div>
                    {a.messageAm && <p className="text-sm text-ink-soft"><span className="font-semibold text-indigo-ink">Amharic:</span> {a.messageAm}</p>}
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-muted">
                        <Badge tone={badge.tone}>{badge.label}</Badge>
                        <span className="inline-flex items-center gap-1"><CalendarClock className="size-3.5" aria-hidden />{a.expiresAt ? `${a.status === 'EXPIRED' ? 'Ended' : 'Ends'} ${formatAddis(a.expiresAt)}` : 'No end time'}</span>
                        <span>Last changed by {a.updatedBy ?? 'a former staff member'} · {formatAddis(a.updatedAt, false)}</span>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Button size="sm" variant="secondary" leadingIcon={<Pencil className="size-3.5" aria-hidden />} onClick={() => setForm({ open: true, editing: a })}>Edit</Button>
                        {a.status === 'LIVE'
                          ? <Button size="sm" variant="secondary" loading={busy === `pub-${a.id}`} onClick={() => run(`pub-${a.id}`, () => adminService.publishAnnouncement(a.id, false), 'Announcement taken down.', after)}>Unpublish</Button>
                          : <Button size="sm" loading={busy === `pub-${a.id}`} disabled={a.status === 'EXPIRED'} title={a.status === 'EXPIRED' ? 'Change or clear the end time first' : undefined}
                              onClick={() => run(`pub-${a.id}`, () => adminService.publishAnnouncement(a.id, true), 'Announcement published.', after)}>Publish</Button>}
                        <Button size="sm" variant="dangerOutline" leadingIcon={<Trash2 className="size-3.5" aria-hidden />} onClick={() => setRemoving(a)}>Delete</Button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
      </Card>

      <Dialog open={form.open} onClose={() => setForm({ open: false, editing: null })} size="lg"
        title={form.editing ? 'Edit announcement' : 'New announcement'}
        description={form.editing?.status === 'LIVE' ? 'This announcement is live: your changes show on open pages within 30 seconds.' : undefined}>
        {form.open && <AnnouncementForm key={form.editing?.id ?? 'new'} editing={form.editing} onClose={() => setForm({ open: false, editing: null })} onSaved={() => void reload()} />}
      </Dialog>

      <Dialog open={!!removing} onClose={() => setRemoving(null)} title="Delete this announcement?"
        description={removing?.status === 'LIVE' ? 'It disappears from every page right away. This cannot be undone.' : 'This cannot be undone.'}>
        {removing && (
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setRemoving(null)}>Cancel</Button>
            <Button variant="danger" loading={busy === `del-${removing.id}`}
              onClick={() => run(`del-${removing.id}`, () => adminService.deleteAnnouncement(removing.id), 'Announcement deleted.', () => { setRemoving(null); after(); })}>Delete</Button>
          </div>
        )}
      </Dialog>
    </Gate>
  );
}
