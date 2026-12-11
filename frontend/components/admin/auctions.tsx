'use client';

import { LotImage } from '@/components/ui/lot-image';
import { ArrowLeft, ImagePlus, Pause, Pencil, Play, Plus, Rocket, Square, Tags, Trash2, Trophy, X } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { GoalBar } from '@/components/auctions/auction-card';
import { Pagination } from '@/components/dashboard/pagination';
import { Button, buttonStyles } from '@/components/ui/button';
import { Checkbox, Field } from '@/components/ui/field';
import { FilterSelect, SelectField, Tabs, TextareaField } from '@/components/ui/form-controls';
import { Card, EmptyState, ErrorState, FormAlert, Skeleton } from '@/components/ui/primitives';
import { Detail, StatusBadge } from '@/components/ui/status';
import { useAdmin } from '@/hooks/use-admin';
import { useFetch } from '@/hooks/use-fetch';
import { usePolling } from '@/hooks/use-polling';
import { useToast } from '@/hooks/use-toast';
import { ApiError } from '@/lib/api';
import { errorMessage } from '@/lib/forms';
import { CONDITIONS, etb, statusInfo } from '@/lib/format';
import { fromAddisInput, toAddisInput } from '@/lib/time';
import { formatDate } from '@/lib/utils';
import { adminService } from '@/services/admin';
import { auctionsService } from '@/services/auctions';
import type { AdminAuction, AuctionStatus, Category, Spec } from '@/types/admin';
import { AddisTimeField, type QuickPick } from './addis-time-field';
import { ActionDialog, AdminHeader, DataTable, Gate, SearchBox, SectionCard, Toolbar, useAction } from './ui';

const STATUSES: AuctionStatus[] = ['DRAFT', 'PUBLISHED', 'LIVE', 'PAUSED', 'CLOSED', 'COMPLETED', 'CANCELLED'];

export function AdminAuctionList() {
  const { can } = useAdmin();
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const { data, error, loading, reload } = useFetch(() => adminService.auctions({ status, q, page, limit: 20 }), [status, q, page]);
  return (
    <Gate any={['auctions.read']}>
      <AdminHeader eyebrow="Auction Management" title="Auctions" description="Create, publish and run auctions. Fees and dates lock once customers register."
        action={can('auctions.create') && <Link href="/admin/auctions/new" className={buttonStyles('primary', 'md')}><Plus className="size-4" aria-hidden />New auction</Link>} />
      <Card>
        <Toolbar>
          <SearchBox placeholder="Search by title" onSearch={(v) => { setQ(v); setPage(1); }} />
          <FilterSelect label="Status" value={status} onChange={(v) => { setStatus(v); setPage(1); }} options={[{ value: '', label: 'All statuses' }, ...STATUSES.map((s) => ({ value: s, label: statusInfo(s).label }))]} />
        </Toolbar>
        <DataTable rows={data?.items} loading={loading} error={error} onRetry={reload} rowHref={(a) => `/admin/auctions/${a.id}`}
          empty={<EmptyState icon={<Plus className="size-7" aria-hidden />} title="No auctions here">Create a draft to get started.</EmptyState>}
          columns={[
            { key: 'title', header: 'Auction', cell: (a) => (
              <div className="flex items-center gap-3">
                <span className="size-11 shrink-0 overflow-hidden rounded-lg bg-paper-deep"><LotImage src={a.coverImageUrl} loading="lazy" className="size-full object-cover" iconClassName="size-4" /></span>
                <span className="min-w-0"><span className="block truncate font-bold">{a.title}</span><span className="text-xs text-ink-muted">{a.category?.name ?? 'Uncategorised'}</span></span>
              </div>) },
            { key: 'status', header: 'Status', cell: (a) => <StatusBadge status={a.status} /> },
            { key: 'goal', header: 'Goal', hideOnMobile: true, cell: (a) => <div className="w-32"><GoalBar compact confirmed={a.confirmedRegistrations} goal={a.registrationGoal} /><span className="text-xs tabular text-ink-muted">{a.confirmedRegistrations}/{a.registrationGoal} verified</span></div> },
            { key: 'bid', header: 'Leading bid', cell: (a) => <span className="tabular font-semibold">{etb(a.currentBidAmount ?? null, '—')}</span> },
            { key: 'when', header: 'Schedule', hideOnMobile: true, cell: (a) => <span className="text-xs text-ink-soft">{formatDate(a.startsAt, true)}<br />→ {formatDate(a.endsAt, true)}</span> },
          ]} />
        {data && <Pagination page={page} limit={20} total={data.total} onPage={setPage} />}
      </Card>
      {can('categories.manage') && <CategoryManager />}
    </Gate>
  );
}

// ------------------------------------------------------------------ categories

function CategoryDialog({ category, onClose, onSaved }: { category?: Category; onClose: () => void; onSaved: (c: Category) => void }) {
  return (
    <ActionDialog open onClose={onClose} title={category ? `Rename ${category.name}` : 'New category'}
      description={category ? 'Auctions in this category move with it.' : 'Customers can browse auctions by category.'}
      fields={[
        { name: 'name', label: 'Name', type: 'text', required: true, defaultValue: category?.name, placeholder: 'Vehicles' },
        { name: 'description', label: 'Description', type: 'textarea', defaultValue: category?.description ?? '' },
      ]}
      submitLabel={category ? 'Save' : 'Create category'}
      onSubmit={async (v) => {
        const body = { name: v.name, description: v.description || undefined };
        onSaved(category ? await adminService.updateCategory(category.id, body) : await adminService.createCategory(body));
      }} />
  );
}

/** Add, rename and delete auction categories (categories.manage). */
function CategoryManager() {
  const toast = useToast();
  const { data, error, loading, reload } = useFetch(() => adminService.categories());
  const [editing, setEditing] = useState<Category | 'new' | null>(null);
  const { busy, run } = useAction();
  return (
    <SectionCard className="mt-6" title="Categories" description="Used to group auctions on the public site. A category can only be deleted when no auction uses it."
      action={<Button size="sm" variant="secondary" onClick={() => setEditing('new')} leadingIcon={<Plus className="size-4" aria-hidden />}>New category</Button>}>
      {loading && !data ? <Skeleton className="m-5 h-20" /> : error && !data ? <ErrorState message={error} onRetry={reload} /> : (
        <ul className="divide-y divide-line">
          {!data?.length && <li className="px-5 py-6"><EmptyState icon={<Tags className="size-7" aria-hidden />} title="No categories yet">Create one, then choose it when you add an auction.</EmptyState></li>}
          {data?.map((c) => {
            const used = c._count?.auctions ?? 0;
            return (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                <span className="min-w-0"><b>{c.name}</b><span className="block text-xs text-ink-muted">{c.description ? `${c.description} · ` : ''}{used} auction{used === 1 ? '' : 's'}</span></span>
                <span className="flex gap-1">
                  <Button size="sm" variant="ghost" onClick={() => setEditing(c)} leadingIcon={<Pencil className="size-4" aria-hidden />}>Rename</Button>
                  <Button size="sm" variant="ghost" disabled={used > 0} title={used > 0 ? 'Move its auctions to another category first' : undefined} loading={busy === c.id}
                    onClick={() => run(c.id, () => adminService.deleteCategory(c.id), 'Category deleted.', reload)} leadingIcon={<Trash2 className="size-4" aria-hidden />}>Delete</Button>
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {editing && (
        <CategoryDialog category={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)}
          onSaved={(c) => { toast.success(editing === 'new' ? `Category “${c.name}” created.` : 'Category renamed.'); void reload(); }} />
      )}
    </SectionCard>
  );
}

// ------------------------------------------------------------------ form

interface FormState {
  title: string; summary: string; description: string; categoryId: string; condition: string; location: string;
  startingBid: string; minIncrement: string; registrationFee: string; registrationGoal: string;
  registrationClosesAt: string; startsAt: string; endsAt: string; specifications: Spec[]; requireEligibilityReview: boolean;
}

function toForm(a?: AdminAuction): FormState {
  return {
    title: a?.title ?? '', summary: a?.summary ?? '', description: a?.description ?? '', categoryId: a?.categoryId ?? '', condition: a?.condition ?? 'USED_GOOD', location: a?.location ?? '',
    startingBid: a?.startingBid ?? '', minIncrement: a?.minIncrement ?? '', registrationFee: a?.registrationFee ?? '', registrationGoal: a ? String(a.registrationGoal) : '',
    registrationClosesAt: toAddisInput(a?.registrationClosesAt), startsAt: toAddisInput(a?.startsAt), endsAt: toAddisInput(a?.endsAt), specifications: a?.specifications ?? [],
    requireEligibilityReview: !!a?.requireEligibilityReview,
  };
}

// Quick picks for the schedule, all in Addis Ababa time.
const HOUR = 3_600_000;
/** Today in Addis Ababa plus `days`, at `hour`:00. */
function addisDayAt(days: number, hour: number) {
  return `${toAddisInput(new Date(Date.now() + days * 24 * HOUR).toISOString()).slice(0, 10)}T${String(hour).padStart(2, '0')}:00`;
}
const shift = (v: string, ms: number) => toAddisInput(new Date(new Date(fromAddisInput(v)!).getTime() + ms).toISOString());
const opensPicks = (): QuickPick[] => [
  { label: 'Tomorrow 9 AM', value: addisDayAt(1, 9) }, { label: 'Tomorrow 3 PM', value: addisDayAt(1, 15) },
  { label: 'In 3 days, 3 PM', value: addisDayAt(3, 15) }, { label: 'In a week, 3 PM', value: addisDayAt(7, 15) },
];
const afterOpening = (start: string): QuickPick[] => (start ? [
  { label: '2 hours after opening', value: shift(start, 2 * HOUR) }, { label: '1 day after', value: shift(start, 24 * HOUR) },
  { label: '3 days after', value: shift(start, 72 * HOUR) }, { label: '1 week after', value: shift(start, 168 * HOUR) },
] : []);
const beforeOpening = (start: string): QuickPick[] => (start ? [
  { label: 'At opening', value: start }, { label: '6 hours before opening', value: shift(start, -6 * HOUR) }, { label: '1 day before', value: shift(start, -24 * HOUR) },
] : []);

export function AuctionForm({ auction, onSaved }: { auction?: AdminAuction; onSaved: (a: AdminAuction) => void }) {
  const toast = useToast();
  const { can } = useAdmin();
  // The public list: everyone who can write an auction sees every category, not only category managers.
  const cats = useFetch(() => auctionsService.categories().catch(() => [] as Category[]));
  const [newCategory, setNewCategory] = useState(false);
  const [f, setF] = useState<FormState>(() => toForm(auction));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof FormState) => (e: { target: { value: string } }) => setF((s) => ({ ...s, [k]: e.target.value }));
  const setTime = (k: 'startsAt' | 'endsAt' | 'registrationClosesAt') => (v: string) => setF((s) => ({ ...s, [k]: v }));
  const locked = auction && auction.status !== 'DRAFT';
  const moneyLocked = locked && ((auction?.registrationCount ?? 0) > 0 || auction?.status !== 'PUBLISHED' || (auction?.confirmedRegistrations ?? 0) > 0);
  // Dates are fixed once bidding has started or any customer has paid (a payment that was not rejected).
  const schedulePaid = (auction?.paymentCount ?? 0) > 0;
  const scheduleLocked = locked && (auction?.status !== 'PUBLISHED' || schedulePaid);

  async function save() {
    setBusy(true); setErrors({}); setFormError(null);
    const body: Record<string, unknown> = {
      title: f.title, summary: f.summary, description: f.description, categoryId: f.categoryId || null, condition: f.condition, location: f.location || undefined,
      specifications: f.specifications.filter((s) => s.label.trim() && s.value.trim()),
    };
    if (!moneyLocked) Object.assign(body, { startingBid: Number(f.startingBid), minIncrement: Number(f.minIncrement), registrationFee: Number(f.registrationFee), registrationGoal: Number(f.registrationGoal), requireEligibilityReview: f.requireEligibilityReview });
    if (!scheduleLocked) Object.assign(body, { startsAt: fromAddisInput(f.startsAt), endsAt: fromAddisInput(f.endsAt), registrationClosesAt: f.registrationClosesAt ? fromAddisInput(f.registrationClosesAt) : null });
    try {
      const saved = auction ? await adminService.updateAuction(auction.id, body) : await adminService.createAuction(body);
      toast.success(auction ? 'Auction updated.' : 'Draft created. Add photos, then publish.');
      onSaved(saved);
    } catch (e) {
      if (e instanceof ApiError && e.fieldErrors) setErrors(Object.fromEntries(Object.entries(e.fieldErrors).map(([k, v]) => [k, v[0]])));
      setFormError(errorMessage(e));
    } finally { setBusy(false); }
  }

  return (
    <div className="space-y-6">
      {formError && <FormAlert>{formError}</FormAlert>}
      {newCategory && (
        <CategoryDialog onClose={() => setNewCategory(false)}
          onSaved={(c) => { toast.success(`Category “${c.name}” created and selected.`); setF((s) => ({ ...s, categoryId: c.id })); void cats.reload(); }} />
      )}
      <SectionCard title="Item">
        <div className="grid gap-4 p-5 md:grid-cols-2">
          <div className="md:col-span-2"><Field label="Title" value={f.title} onChange={set('title')} error={errors.title} maxLength={120} /></div>
          <div className="md:col-span-2"><Field label="Short summary" value={f.summary} onChange={set('summary')} error={errors.summary} hint="One or two sentences shown on auction cards." maxLength={300} /></div>
          <div className="md:col-span-2"><TextareaField label="Description" rows={6} value={f.description} onChange={set('description')} error={errors.description} /></div>
          <div>
            <SelectField label="Category" value={f.categoryId} onChange={set('categoryId')} placeholder="Uncategorised" options={(cats.data ?? []).map((c) => ({ value: c.id, label: c.name }))} error={errors.categoryId}
              hint={!cats.data?.length && !can('categories.manage') ? 'No categories yet. Ask someone who manages categories to add one.' : undefined} />
            {can('categories.manage') && <button type="button" onClick={() => setNewCategory(true)} className="mt-1.5 inline-flex items-center gap-1 text-sm font-semibold text-blue-700 hover:underline"><Plus className="size-3.5" aria-hidden />New category</button>}
          </div>
          <SelectField label="Condition" value={f.condition} onChange={set('condition')} options={Object.entries(CONDITIONS).map(([value, label]) => ({ value, label }))} />
          <Field label="Location" optional value={f.location} onChange={set('location')} />
        </div>
        <div className="border-t border-line p-5">
          <p className="mb-3 text-sm font-semibold">Specifications</p>
          <div className="space-y-2">
            {f.specifications.map((s, i) => (
              <div key={i} className="grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)_auto] gap-2">
                <input aria-label={`Specification ${i + 1} name`} value={s.label} onChange={(e) => setF((st) => ({ ...st, specifications: st.specifications.map((x, j) => j === i ? { ...x, label: e.target.value } : x) }))} placeholder="Brand" className="h-10 rounded-lg border border-line-strong px-3 text-sm focus:border-blue-500 focus:outline-none focus:ring-4 focus:ring-blue-500/15" />
                <input aria-label={`Specification ${i + 1} value`} value={s.value} onChange={(e) => setF((st) => ({ ...st, specifications: st.specifications.map((x, j) => j === i ? { ...x, value: e.target.value } : x) }))} placeholder="Value" className="h-10 rounded-lg border border-line-strong px-3 text-sm focus:border-blue-500 focus:outline-none focus:ring-4 focus:ring-blue-500/15" />
                <button type="button" onClick={() => setF((st) => ({ ...st, specifications: st.specifications.filter((_, j) => j !== i) }))} className="grid size-10 place-items-center rounded-lg text-ink-muted hover:bg-coral-50 hover:text-coral-700" aria-label="Remove specification"><X className="size-4" aria-hidden /></button>
              </div>
            ))}
          </div>
          <Button variant="secondary" size="sm" className="mt-3" onClick={() => setF((s) => ({ ...s, specifications: [...s.specifications, { label: '', value: '' }] }))} leadingIcon={<Plus className="size-4" aria-hidden />}>Add specification</Button>
        </div>
      </SectionCard>

      <SectionCard title="Money terms" description={moneyLocked ? 'Locked: customers have registered against these terms.' : 'All amounts in birr.'}>
        <div className="grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Starting bid" type="number" value={f.startingBid} onChange={set('startingBid')} error={errors.startingBid} disabled={moneyLocked} />
          <Field label="Minimum increment" type="number" value={f.minIncrement} onChange={set('minIncrement')} error={errors.minIncrement} disabled={moneyLocked} />
          <Field label="Registration fee" type="number" value={f.registrationFee} onChange={set('registrationFee')} error={errors.registrationFee} disabled={moneyLocked} hint="0 for free entry" />
          <Field label="Registration goal" type="number" value={f.registrationGoal} onChange={set('registrationGoal')} error={errors.registrationGoal} disabled={moneyLocked} hint="Verified registrations needed" />
        </div>
        <div className="border-t border-line px-5 py-4">
          <Checkbox disabled={moneyLocked} checked={f.requireEligibilityReview} onChange={(e) => setF((s) => ({ ...s, requireEligibilityReview: e.target.checked }))}
            label={<><b className="text-indigo-ink">Require manual eligibility review</b> &mdash; off for most lots: a verified fee lets the customer bid straight away. Turn on for special lots (very high value, restricted buyers); the Registration team then approves each bidder.</>} />
        </div>
      </SectionCard>

      <SectionCard title="Schedule" description={scheduleLocked ? (schedulePaid && auction?.status === 'PUBLISHED' ? 'Locked: a customer has paid against these dates.' : 'Locked once bidding has started.') : 'All times are Addis Ababa time (EAT), whatever your device is set to. Customers see them in their own time.'}>
        <div className="grid gap-6 p-5 md:grid-cols-2 xl:grid-cols-3">
          <AddisTimeField label="Bidding opens" value={f.startsAt} onChange={setTime('startsAt')} error={errors.startsAt} disabled={scheduleLocked} picks={opensPicks()} />
          <AddisTimeField label="Bidding closes" value={f.endsAt} onChange={setTime('endsAt')} error={errors.endsAt} disabled={scheduleLocked} picks={afterOpening(f.startsAt)}
            warning={f.startsAt && f.endsAt && f.endsAt <= f.startsAt ? 'Bidding closes before it opens.' : undefined} />
          <AddisTimeField label="Registration closes" optional value={f.registrationClosesAt} onChange={setTime('registrationClosesAt')} error={errors.registrationClosesAt} disabled={scheduleLocked} picks={beforeOpening(f.startsAt)}
            warning={f.registrationClosesAt && f.endsAt && f.registrationClosesAt > f.endsAt ? 'Registration closes after bidding has ended.' : undefined} />
        </div>
      </SectionCard>
      <div className="flex justify-end"><Button size="lg" onClick={save} loading={busy}>{auction ? 'Save changes' : 'Create draft'}</Button></div>
    </div>
  );
}

export function NewAuction() {
  const router = useRouter();
  return (
    <Gate any={['auctions.create']}>
      <Link href="/admin/auctions" className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-blue-700 hover:underline"><ArrowLeft className="size-4" aria-hidden />Auctions</Link>
      <AdminHeader title="New auction" description="Drafts are private. You can add photos and publish once it is ready." />
      <AuctionForm onSaved={(a) => router.replace(`/admin/auctions/${a.id}`)} />
    </Gate>
  );
}

// ------------------------------------------------------------------ detail

function Photos({ a, onChange }: { a: AdminAuction; onChange: () => void }) {
  const { can } = useAdmin();
  const input = useRef<HTMLInputElement>(null);
  const { busy, run } = useAction();
  const editable = can('auctions.edit') && !['COMPLETED', 'CANCELLED'].includes(a.status);
  const images = a.images ?? [];
  const move = (i: number, d: number) => {
    const ids = images.map((x) => x.id);
    const j = i + d;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    void run('order', () => adminService.reorderImages(a.id, ids), 'Order saved.', onChange);
  };
  return (
    <SectionCard title="Photos" description={`${images.length} of 12 · the first photo is the cover`} action={editable && <Button size="sm" variant="secondary" loading={busy === 'upload'} leadingIcon={<ImagePlus className="size-4" aria-hidden />} onClick={() => input.current?.click()}>Add photos</Button>}>
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={(e) => {
        const files = Array.from(e.target.files ?? []);
        e.target.value = '';
        if (files.length) void run('upload', () => adminService.uploadImages(a.id, files), `${files.length} photo${files.length === 1 ? '' : 's'} added.`, onChange);
      }} />
      {images.length === 0 ? <p className="px-5 py-8 text-center text-sm text-ink-muted">No photos yet. JPEG, PNG or WebP, up to 5 MB each.</p> : (
        <ul className="grid grid-cols-2 gap-3 p-5 sm:grid-cols-3 lg:grid-cols-4">
          {images.map((img, i) => (
            <li key={img.id} className="group relative overflow-hidden rounded-xl border border-line bg-paper-deep">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={img.url} alt={`Photo ${i + 1}`} className="aspect-square w-full object-cover" />
              {i === 0 && <span className="absolute left-2 top-2 rounded-full bg-marigold-400 px-2 py-0.5 text-[0.7rem] font-bold text-indigo-deep">Cover</span>}
              {editable && (
                <div className="absolute inset-x-0 bottom-0 flex justify-between bg-indigo-deep/70 p-1.5 text-white">
                  <span className="flex gap-1">
                    <button type="button" onClick={() => move(i, -1)} disabled={i === 0} className="rounded px-2 text-sm disabled:opacity-40" aria-label="Move earlier">←</button>
                    <button type="button" onClick={() => move(i, 1)} disabled={i === images.length - 1} className="rounded px-2 text-sm disabled:opacity-40" aria-label="Move later">→</button>
                  </span>
                  <button type="button" onClick={() => run(`rm-${img.id}`, () => adminService.removeImage(a.id, img.id), 'Photo removed.', onChange)} className="rounded p-1 hover:bg-coral-500" aria-label="Remove photo"><Trash2 className="size-4" aria-hidden /></button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </SectionCard>
  );
}

function BidsPanel({ a, onChange }: { a: AdminAuction; onChange: () => void }) {
  const { can } = useAdmin();
  const [page, setPage] = useState(1);
  const bids = useFetch(() => adminService.auctionBids(a.id, page), [a.id, page]);
  usePolling(() => { void bids.reload(); }, a.status === 'LIVE' ? 5000 : null);
  const [voiding, setVoiding] = useState<string | null>(null);
  return (
    <Gate any={['bids.read']}>
      <SectionCard title="Bidding history" description={a.status === 'LIVE' ? 'Live · refreshes every 5 seconds' : `${a.bidCount} bids`}>
        <DataTable rows={bids.data?.items} loading={bids.loading} error={bids.error} onRetry={bids.reload}
          empty={<p className="px-5 py-8 text-center text-sm text-ink-muted">No bids yet.</p>}
          columns={[
            { key: 'seq', header: '#', cell: (b) => <span className="tabular font-bold">{b.sequence}</span> },
            { key: 'amount', header: 'Amount', cell: (b) => <span className={b.void ? 'tabular line-through text-ink-muted' : 'tabular font-bold'}>{etb(b.amount)}{b.id === a.currentBidId && !b.void && <span className="ml-2 rounded-full bg-leaf-50 px-2 text-xs text-leaf-700">leading</span>}</span> },
            { key: 'bidder', header: 'Bidder', cell: (b) => <span><b>Bidder {b.registration.bidderNumber}</b><span className="block text-xs text-ink-muted">{b.user.telegramUsername ? `@${b.user.telegramUsername} · ` : ''}{b.user.fullName} · {b.user.phone}</span></span> },
            { key: 'time', header: 'Time', hideOnMobile: true, cell: (b) => <span className="text-xs tabular">{new Date(b.createdAt).toLocaleString('en-GB')}</span> },
            { key: 'void', header: '', cell: (b) => b.void ? <span className="text-xs text-coral-700">Voided: {b.void.reason}</span>
              : can('bids.void') && ['LIVE', 'PAUSED', 'CLOSED'].includes(a.status) ? <Button size="sm" variant="dangerOutline" onClick={(e) => { e.stopPropagation(); setVoiding(b.id); }}>Request void</Button> : null },
          ]} />
        {bids.data && <Pagination page={page} limit={50} total={bids.data.total} onPage={setPage} />}
      </SectionCard>
      <ActionDialog open={!!voiding} onClose={() => setVoiding(null)} title="Request a bid void" description="A second person with approval rights must agree before the bid is voided. The bid itself is never deleted."
        fields={[{ name: 'reason', label: 'Reason', type: 'textarea', required: true }]} submitLabel="Send for approval" variant="danger"
        onSubmit={async (v) => { await adminService.voidBid(voiding!, v.reason); onChange(); }} />
    </Gate>
  );
}

function RegistrationsPanel({ a }: { a: AdminAuction }) {
  const regs = useFetch(() => adminService.registrations({ auctionId: a.id, limit: 50 }), [a.id]);
  return (
    <Gate any={['registrations.read']}>
      <SectionCard title="Registrations" description="Everyone who registered for this auction.">
        <DataTable rows={regs.data?.items} loading={regs.loading} error={regs.error}
          empty={<p className="px-5 py-8 text-center text-sm text-ink-muted">No registrations yet.</p>}
          columns={[
            { key: 'n', header: 'Bidder', cell: (r: any) => <b className="tabular">#{r.bidderNumber}</b> },
            { key: 'who', header: 'Customer', cell: (r: any) => <span><b>{r.user.fullName}</b><span className="block text-xs text-ink-muted">{r.user.phone}</span></span> },
            { key: 'status', header: 'Status', cell: (r: any) => <StatusBadge status={r.status} /> },
            { key: 'pay', header: 'Payment', hideOnMobile: true, cell: (r: any) => r.payments[0] ? <span className="text-xs"><StatusBadge status={r.payments[0].status} context="payment" /> <span className="font-mono">{r.payments[0].reference}</span></span> : <span className="text-xs text-ink-muted">None yet</span> },
            { key: 'outcome', header: 'Outcome', hideOnMobile: true, cell: (r: any) => r.outcome ? <b className={r.outcome === 'WON' ? 'text-leaf-700' : 'text-ink-muted'}>{r.outcome === 'WON' ? 'Winner' : 'Unsuccessful'}</b> : '—' },
          ]} />
      </SectionCard>
    </Gate>
  );
}

export function AdminAuctionDetail({ id }: { id: string }) {
  const { can } = useAdmin();
  const toast = useToast();
  const { data: a, error, loading, reload, setData } = useFetch(() => adminService.auction(id), [id]);
  const [tab, setTab] = useState<'overview' | 'edit' | 'registrations' | 'bids'>('overview');
  const [dialog, setDialog] = useState<null | 'pause' | 'close' | 'cancel' | 'resume'>(null);
  const { busy, run } = useAction();
  usePolling(() => { void reload(); }, a?.status === 'LIVE' ? 10000 : null);
  if (loading && !a) return <Skeleton className="h-96" />;
  if (error || !a) return <ErrorState message={error ?? 'Not found'} onRetry={reload} />;

  const act = (action: Parameters<typeof adminService.auctionAction>[1], label: string, body?: unknown) =>
    run(action, () => adminService.auctionAction(id, action, body), label, reload);

  return (
    <Gate any={['auctions.read']}>
      <Link href="/admin/auctions" className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-blue-700 hover:underline"><ArrowLeft className="size-4" aria-hidden />Auctions</Link>
      <AdminHeader title={a.title} description={a.summary}
        action={<>
          {a.status === 'DRAFT' && can('auctions.publish') && <Button onClick={() => act('publish', 'Published. Customers can now register.')} loading={busy === 'publish'} leadingIcon={<Rocket className="size-4" aria-hidden />}>Publish</Button>}
          {a.status === 'PUBLISHED' && can('auctions.publish') && <Button onClick={() => act('open', 'Bidding is open.')} loading={busy === 'open'} leadingIcon={<Play className="size-4" aria-hidden />} disabled={a.confirmedRegistrations < a.registrationGoal}>Open bidding</Button>}
          {a.status === 'LIVE' && can('auctions.control') && <Button variant="secondary" onClick={() => setDialog('pause')} leadingIcon={<Pause className="size-4" aria-hidden />}>Pause</Button>}
          {a.status === 'PAUSED' && can('auctions.control') && <Button onClick={() => setDialog('resume')} leadingIcon={<Play className="size-4" aria-hidden />}>Resume</Button>}
          {['LIVE', 'PAUSED'].includes(a.status) && can('auctions.control') && <Button variant="secondary" onClick={() => setDialog('close')} leadingIcon={<Square className="size-4" aria-hidden />}>Close now</Button>}
          {a.status === 'CLOSED' && can('auctions.results') && <Button onClick={() => act('finalize', 'Results finalised and bidders notified.')} loading={busy === 'finalize'} leadingIcon={<Trophy className="size-4" aria-hidden />}>Finalise results</Button>}
          {!['COMPLETED', 'CANCELLED'].includes(a.status) && can('auctions.cancel') && !a.pendingApproval && <Button variant="dangerOutline" onClick={() => setDialog('cancel')}>Cancel auction</Button>}
        </>} />

      <div className="mb-6 flex flex-wrap items-center gap-3">
        <StatusBadge status={a.status} />
        {a.pendingApproval && <span className="rounded-full bg-marigold-300/40 px-3 py-0.5 text-xs font-bold text-[#7a5200]">Waiting for approval: {a.pendingApproval.type.replace('_', ' ').toLowerCase()}</span>}
        {!!a.openDisputes && <Link href="/admin/disputes" className="rounded-full bg-coral-50 px-3 py-0.5 text-xs font-bold text-coral-700">{a.openDisputes} open dispute{a.openDisputes === 1 ? '' : 's'}</Link>}
      </div>

      <Tabs label="Auction sections" value={tab} onChange={setTab} tabs={[
        { value: 'overview', label: 'Overview' },
        ...(can('auctions.edit') ? [{ value: 'edit' as const, label: 'Edit' }] : []),
        { value: 'registrations', label: 'Registrations', count: a.registrationCount },
        { value: 'bids', label: 'Bids', count: a.bidCount },
      ]} />
      <div className="mt-6 space-y-6">
        {tab === 'overview' && (
          <>
            <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
              <SectionCard title="Key facts">
                <dl className="grid grid-cols-2 gap-5 p-5 sm:grid-cols-3">
                  <Detail label="Starting bid">{etb(a.startingBid)}</Detail>
                  <Detail label="Increment">{etb(a.minIncrement)}</Detail>
                  <Detail label="Registration fee">{etb(a.registrationFee)}</Detail>
                  <Detail label="Leading bid">{etb(a.currentBidAmount)}</Detail>
                  <Detail label="Bids">{a.bidCount}</Detail>
                  <Detail label="Condition">{CONDITIONS[a.condition]}</Detail>
                  <Detail label="Opens">{formatDate(a.startsAt, true)}</Detail>
                  <Detail label="Closes">{formatDate(a.endsAt, true)}</Detail>
                  <Detail label="Created by">{a.createdBy?.fullName}</Detail>
                </dl>
                <div className="border-t border-line p-5"><GoalBar confirmed={a.confirmedRegistrations} goal={a.registrationGoal} /></div>
              </SectionCard>
              <SectionCard title="Results">
                <div className="p-5">
                  {a.status === 'COMPLETED' ? (a.winner ? (
                    <div className="rounded-xl bg-leaf-50 p-4">
                      <p className="flex items-center gap-2 font-bold text-leaf-700"><Trophy className="size-5" aria-hidden />Winning bid {etb(a.winningAmount)}</p>
                      <p className="mt-1 text-sm">{a.winner.fullName} · {a.winner.phone} · {a.winner.email}</p>
                    </div>
                  ) : <p className="text-sm text-ink-soft">Completed with no valid bids.</p>)
                    : <p className="text-sm text-ink-soft">{a.status === 'CLOSED' ? 'Bidding has closed. Settle any disputes, then finalise to confirm the highest valid bid.' : 'Results are confirmed after bidding closes.'}</p>}
                  {a.registrationStats && (
                    <ul className="mt-4 space-y-1 text-sm">{Object.entries(a.registrationStats).map(([k, v]) => <li key={k} className="flex justify-between"><span className="text-ink-soft">{statusInfo(k).label}</span><b className="tabular">{v}</b></li>)}</ul>
                  )}
                </div>
              </SectionCard>
            </div>
            <Photos a={a} onChange={reload} />
          </>
        )}
        {tab === 'edit' && <AuctionForm key={a.updatedAt as unknown as string} auction={a} onSaved={(u) => { setData({ ...a, ...u }); void reload(); toast.success('Saved.'); }} />}
        {tab === 'registrations' && <RegistrationsPanel a={a} />}
        {tab === 'bids' && <BidsPanel a={a} onChange={reload} />}
      </div>

      <ActionDialog open={dialog === 'pause'} onClose={() => setDialog(null)} title="Pause bidding" fields={[{ name: 'reason', label: 'Reason (recorded in the audit trail)', type: 'textarea', required: true }]} submitLabel="Pause" onSubmit={async (v) => { await adminService.auctionAction(id, 'pause', v); void reload(); }} />
      <ActionDialog open={dialog === 'resume'} onClose={() => setDialog(null)} title="Resume bidding" description="Optionally extend the closing time to make up for the pause." fields={[{ name: 'endsAt', label: 'New closing time (Addis Ababa time)', type: 'datetime-local', defaultValue: toAddisInput(a.endsAt) }]} submitLabel="Resume" onSubmit={async (v) => { const endsAt = v.endsAt as string | undefined; await adminService.auctionAction(id, 'resume', endsAt && endsAt !== new Date(a.endsAt).toISOString() ? { endsAt } : {}); void reload(); }} />
      <ActionDialog open={dialog === 'close'} onClose={() => setDialog(null)} title="Close bidding early" fields={[{ name: 'reason', label: 'Reason', type: 'textarea', required: true }]} submitLabel="Close bidding" variant="danger" onSubmit={async (v) => { await adminService.auctionAction(id, 'close', v); void reload(); }} />
      <ActionDialog open={dialog === 'cancel'} onClose={() => setDialog(null)} title="Cancel this auction"
        description={a.confirmedRegistrations || a.bidCount ? 'People have paid or bid, so a second approver must agree. On approval every verified fee is opened for refund.' : 'Nobody has paid yet, so the auction is cancelled immediately.'}
        fields={[{ name: 'reason', label: 'Reason (shown to registered customers)', type: 'textarea', required: true }]} submitLabel="Cancel auction" variant="danger"
        onSubmit={async (v) => { const r = await adminService.auctionAction(id, 'cancel', v); toast.success(r.approvalRequired ? 'Sent for approval.' : 'Auction cancelled.'); void reload(); }} />
    </Gate>
  );
}
