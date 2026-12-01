'use client';

import { ArrowLeft, ImagePlus, Pause, Pencil, Play, Plus, Rocket, Square, Tags, Trash2, Trophy, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { GoalBar } from '@/components/auctions/auction-card';
import { Pagination } from '@/components/dashboard/pagination';
import { Button, buttonStyles } from '@/components/ui/button';
import { Checkbox, Field } from '@/components/ui/field';
import { FilterSelect, SelectField, Tabs, TextareaField } from '@/components/ui/form-controls';
import { Card, EmptyState, ErrorState, FormAlert, Skeleton } from '@/components/ui/primitives';
import { Detail, StatusBadge, useStatusLabel } from '@/components/ui/status';
import { useDateFormat } from '@/hooks/use-date-format';
import { LOCALE_LABELS } from '@/i18n/routing';
import { useAdmin } from '@/hooks/use-admin';
import { useFetch } from '@/hooks/use-fetch';
import { usePolling } from '@/hooks/use-polling';
import { useToast } from '@/hooks/use-toast';
import { ApiError } from '@/lib/api';
import { errorMessage } from '@/lib/forms';
import { etb, fromLocalInput, toLocalInput } from '@/lib/format';
import { cn } from '@/lib/utils';
import { adminService } from '@/services/admin';
import { auctionsService } from '@/services/auctions';
import type { AdminAuction, AuctionStatus, Category, ContentTranslations, Spec } from '@/types/admin';
import { ActionDialog, AdminHeader, DataTable, Gate, SearchBox, SectionCard, Toolbar, useAction } from './ui';

const STATUSES: AuctionStatus[] = ['DRAFT', 'PUBLISHED', 'LIVE', 'PAUSED', 'CLOSED', 'COMPLETED', 'CANCELLED'];
const CONDITION_KEYS = ['NEW', 'LIKE_NEW', 'USED_GOOD', 'USED_FAIR', 'FOR_PARTS'] as const;
/** Languages staff can translate content into (the original is written in the main fields). */
const CONTENT_LANGS = ['am', 'ti', 'om'] as const;

export function AdminAuctionList() {
  const t = useTranslations('admin.auctions');
  const statusLabel = useStatusLabel();
  const fmt = useDateFormat();
  const { can } = useAdmin();
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const { data, error, loading, reload } = useFetch(() => adminService.auctions({ status, q, page, limit: 20 }), [status, q, page]);
  return (
    <Gate any={['auctions.read']}>
      <AdminHeader eyebrow={t('eyebrow')} title={t('title')} description={t('description')}
        action={can('auctions.create') && <Link href="/admin/auctions/new" className={buttonStyles('primary', 'md')}><Plus className="size-4" aria-hidden />{t('newAuction')}</Link>} />
      <Card>
        <Toolbar>
          <SearchBox placeholder={t('search')} onSearch={(v) => { setQ(v); setPage(1); }} />
          <FilterSelect label={t('status')} value={status} onChange={(v) => { setStatus(v); setPage(1); }} options={[{ value: '', label: t('allStatuses') }, ...STATUSES.map((s) => ({ value: s, label: statusLabel(s) }))]} />
        </Toolbar>
        <DataTable rows={data?.items} loading={loading} error={error} onRetry={reload} rowHref={(a) => `/admin/auctions/${a.id}`}
          empty={<EmptyState icon={<Plus className="size-7" aria-hidden />} title={t('empty')}>{t('emptyBody')}</EmptyState>}
          columns={[
            { key: 'title', header: t('auction'), cell: (a) => (
              <div className="flex items-center gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <span className="size-11 shrink-0 overflow-hidden rounded-lg bg-paper-deep">{a.coverImageUrl && <img src={a.coverImageUrl} alt="" className="size-full object-cover" />}</span>
                <span className="min-w-0"><span className="block truncate font-bold">{a.title}</span><span className="text-xs text-ink-muted">{a.category?.name ?? t('uncategorised')}</span></span>
              </div>) },
            { key: 'status', header: t('status'), cell: (a) => <StatusBadge status={a.status} /> },
            { key: 'goal', header: t('goal'), hideOnMobile: true, cell: (a) => <div className="w-32"><GoalBar compact confirmed={a.confirmedRegistrations} goal={a.registrationGoal} /><span className="text-xs tabular text-ink-muted">{t('verifiedOf', { done: a.confirmedRegistrations, goal: a.registrationGoal })}</span></div> },
            { key: 'bid', header: t('leadingBid'), cell: (a) => <span className="tabular font-semibold">{etb(a.currentBidAmount ?? null, '—')}</span> },
            { key: 'when', header: t('schedule'), hideOnMobile: true, cell: (a) => <span className="text-xs text-ink-soft">{fmt.dateTime(a.startsAt)}<br />→ {fmt.dateTime(a.endsAt)}</span> },
          ]} />
        {data && <Pagination page={page} limit={20} total={data.total} onPage={setPage} />}
      </Card>
      {can('categories.manage') && <CategoryManager />}
    </Gate>
  );
}

// ------------------------------------------------------------------ categories

function CategoryDialog({ category, onClose, onSaved }: { category?: Category; onClose: () => void; onSaved: (c: Category) => void }) {
  const t = useTranslations('admin.auctions');
  const tr = category?.translations ?? {};
  return (
    <ActionDialog open onClose={onClose} size="lg" title={category ? t('renameCategory', { name: category.name }) : t('newCategory')}
      description={category ? t('renameDescription') : t('newCategoryDescription')}
      fields={[
        { name: 'name', label: t('name'), type: 'text', required: true, defaultValue: category?.name, placeholder: t('namePlaceholder') },
        { name: 'description', label: t('categoryDescription'), type: 'textarea', defaultValue: category?.description ?? '' },
        // The name in each other language; blank shows the original.
        ...CONTENT_LANGS.map((l) => ({ name: `name_${l}`, label: t('nameIn', { language: LOCALE_LABELS[l].native }), type: 'text' as const, defaultValue: tr[l]?.name ?? '' })),
      ]}
      submitLabel={category ? t('save') : t('createCategory')}
      onSubmit={async (v) => {
        const translations: ContentTranslations = Object.fromEntries(CONTENT_LANGS.map((l) => [l, { ...(tr[l] ?? {}), name: v[`name_${l}`] ?? '' }]));
        const body = { name: v.name, description: v.description || undefined, translations };
        onSaved(category ? await adminService.updateCategory(category.id, body) : await adminService.createCategory(body));
      }} />
  );
}

/** Add, rename and delete auction categories (categories.manage). */
function CategoryManager() {
  const t = useTranslations('admin.auctions');
  const toast = useToast();
  const { data, error, loading, reload } = useFetch(() => adminService.categories());
  const [editing, setEditing] = useState<Category | 'new' | null>(null);
  const { busy, run } = useAction();
  return (
    <SectionCard className="mt-6" title={t('categories')} description={t('categoriesDescription')}
      action={<Button size="sm" variant="secondary" onClick={() => setEditing('new')} leadingIcon={<Plus className="size-4" aria-hidden />}>{t('newCategory')}</Button>}>
      {loading && !data ? <Skeleton className="m-5 h-20" /> : error && !data ? <ErrorState message={error} onRetry={reload} /> : (
        <ul className="divide-y divide-line">
          {!data?.length && <li className="px-5 py-6"><EmptyState icon={<Tags className="size-7" aria-hidden />} title={t('noCategories')}>{t('noCategoriesBody')}</EmptyState></li>}
          {data?.map((c) => {
            const used = c._count?.auctions ?? 0;
            return (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                <span className="min-w-0"><b>{c.name}</b><span className="block text-xs text-ink-muted">{c.description ? `${c.description} · ` : ''}{t('auctionCount', { count: used })}</span></span>
                <span className="flex gap-1">
                  <Button size="sm" variant="ghost" onClick={() => setEditing(c)} leadingIcon={<Pencil className="size-4" aria-hidden />}>{t('rename')}</Button>
                  <Button size="sm" variant="ghost" disabled={used > 0} title={used > 0 ? t('cannotDelete') : undefined} loading={busy === c.id}
                    onClick={() => run(c.id, () => adminService.deleteCategory(c.id), t('categoryDeleted'), reload)} leadingIcon={<Trash2 className="size-4" aria-hidden />}>{t('delete')}</Button>
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {editing && (
        <CategoryDialog category={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)}
          onSaved={(c) => { toast.success(editing === 'new' ? t('categoryCreated', { name: c.name }) : t('categoryRenamed')); void reload(); }} />
      )}
    </SectionCard>
  );
}

// ------------------------------------------------------------------ form

interface FormState {
  title: string; summary: string; description: string; categoryId: string; condition: string; location: string;
  startingBid: string; minIncrement: string; registrationFee: string; registrationGoal: string;
  registrationClosesAt: string; startsAt: string; endsAt: string; specifications: Spec[]; requireEligibilityReview: boolean;
  translations: ContentTranslations;
}

function toForm(a?: AdminAuction): FormState {
  return {
    title: a?.title ?? '', summary: a?.summary ?? '', description: a?.description ?? '', categoryId: a?.categoryId ?? '', condition: a?.condition ?? 'USED_GOOD', location: a?.location ?? '',
    startingBid: a?.startingBid ?? '', minIncrement: a?.minIncrement ?? '', registrationFee: a?.registrationFee ?? '', registrationGoal: a ? String(a.registrationGoal) : '',
    registrationClosesAt: toLocalInput(a?.registrationClosesAt), startsAt: toLocalInput(a?.startsAt), endsAt: toLocalInput(a?.endsAt), specifications: a?.specifications ?? [],
    requireEligibilityReview: !!a?.requireEligibilityReview,
    translations: a?.translations ?? {},
  };
}

export function AuctionForm({ auction, onSaved }: { auction?: AdminAuction; onSaved: (a: AdminAuction) => void }) {
  const t = useTranslations('admin.auctions');
  const tc = useTranslations('auctions.conditions');
  const [lang, setLang] = useState<(typeof CONTENT_LANGS)[number]>('am');
  const setTr = (field: 'title' | 'summary' | 'description') => (e: { target: { value: string } }) =>
    setF((s) => ({ ...s, translations: { ...s.translations, [lang]: { ...(s.translations[lang] ?? {}), [field]: e.target.value } } }));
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
  const locked = auction && auction.status !== 'DRAFT';
  const moneyLocked = locked && ((auction?.registrationCount ?? 0) > 0 || auction?.status !== 'PUBLISHED' || (auction?.confirmedRegistrations ?? 0) > 0);
  const scheduleLocked = locked && auction?.status !== 'PUBLISHED';

  async function save() {
    setBusy(true); setErrors({}); setFormError(null);
    const body: Record<string, unknown> = {
      title: f.title, summary: f.summary, description: f.description, categoryId: f.categoryId || null, condition: f.condition, location: f.location || undefined,
      specifications: f.specifications.filter((s) => s.label.trim() && s.value.trim()),
      translations: f.translations,
    };
    if (!moneyLocked) Object.assign(body, { startingBid: Number(f.startingBid), minIncrement: Number(f.minIncrement), registrationFee: Number(f.registrationFee), registrationGoal: Number(f.registrationGoal), requireEligibilityReview: f.requireEligibilityReview });
    if (!scheduleLocked) Object.assign(body, { startsAt: fromLocalInput(f.startsAt), endsAt: fromLocalInput(f.endsAt), registrationClosesAt: f.registrationClosesAt ? fromLocalInput(f.registrationClosesAt) : null });
    try {
      const saved = auction ? await adminService.updateAuction(auction.id, body) : await adminService.createAuction(body);
      toast.success(auction ? t('updated') : t('draftCreated'));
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
          onSaved={(c) => { toast.success(t('categoryCreatedSelected', { name: c.name })); setF((s) => ({ ...s, categoryId: c.id })); void cats.reload(); }} />
      )}
      <SectionCard title={t('item')}>
        <div className="grid gap-4 p-5 md:grid-cols-2">
          <div className="md:col-span-2"><Field label={t('titleField')} value={f.title} onChange={set('title')} error={errors.title} maxLength={120} /></div>
          <div className="md:col-span-2"><Field label={t('summary')} value={f.summary} onChange={set('summary')} error={errors.summary} hint={t('summaryHint')} maxLength={300} /></div>
          <div className="md:col-span-2"><TextareaField label={t('descriptionField')} rows={6} value={f.description} onChange={set('description')} error={errors.description} /></div>
          <div>
            <SelectField label={t('category')} value={f.categoryId} onChange={set('categoryId')} placeholder={t('uncategorised')} options={(cats.data ?? []).map((c) => ({ value: c.id, label: c.name }))} error={errors.categoryId}
              hint={!cats.data?.length && !can('categories.manage') ? t('noCategoriesHint') : undefined} />
            {can('categories.manage') && <button type="button" onClick={() => setNewCategory(true)} className="mt-1.5 inline-flex items-center gap-1 text-sm font-semibold text-blue-700 hover:underline"><Plus className="size-3.5" aria-hidden />{t('newCategory')}</button>}
          </div>
          <SelectField label={t('condition')} value={f.condition} onChange={set('condition')} options={CONDITION_KEYS.map((value) => ({ value, label: tc(value) }))} />
          <Field label={t('location')} optional value={f.location} onChange={set('location')} />
        </div>
        <div className="border-t border-line p-5">
          <p className="mb-3 text-sm font-semibold">{t('specifications')}</p>
          <div className="space-y-2">
            {f.specifications.map((s, i) => (
              <div key={i} className="grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)_auto] gap-2">
                <input aria-label={t('specName', { n: i + 1 })} value={s.label} onChange={(e) => setF((st) => ({ ...st, specifications: st.specifications.map((x, j) => j === i ? { ...x, label: e.target.value } : x) }))} placeholder={t('specNamePlaceholder')} className="h-10 rounded-lg border border-line-strong px-3 text-sm" />
                <input aria-label={t('specValue', { n: i + 1 })} value={s.value} onChange={(e) => setF((st) => ({ ...st, specifications: st.specifications.map((x, j) => j === i ? { ...x, value: e.target.value } : x) }))} placeholder={t('specValuePlaceholder')} className="h-10 rounded-lg border border-line-strong px-3 text-sm" />
                <button type="button" onClick={() => setF((st) => ({ ...st, specifications: st.specifications.filter((_, j) => j !== i) }))} className="grid size-10 place-items-center rounded-lg text-ink-muted hover:bg-coral-50 hover:text-coral-700" aria-label={t('removeSpec')}><X className="size-4" aria-hidden /></button>
              </div>
            ))}
          </div>
          <Button variant="secondary" size="sm" className="mt-3" onClick={() => setF((s) => ({ ...s, specifications: [...s.specifications, { label: '', value: '' }] }))} leadingIcon={<Plus className="size-4" aria-hidden />}>{t('addSpec')}</Button>
        </div>
      </SectionCard>

      <SectionCard title={t('translations')} description={t('translationsDescription')}>
        <div className="flex gap-1 border-b border-line px-5 pt-3" role="tablist" aria-label={t('translations')}>
          {CONTENT_LANGS.map((l) => {
            const filled = Object.values(f.translations[l] ?? {}).some((v) => v?.trim());
            return (
              <button key={l} type="button" role="tab" aria-selected={lang === l} lang={l} onClick={() => setLang(l)}
                className={cn('-mb-px rounded-t-lg border-b-[3px] px-4 py-2 text-sm font-semibold', lang === l ? 'border-blue-600 text-blue-800' : 'border-transparent text-ink-soft hover:text-indigo-ink')}>
                {LOCALE_LABELS[l].native}{filled && <span className="ml-1.5 inline-block size-1.5 rounded-full bg-leaf-500 align-middle" aria-label={t('translated')} />}
              </button>
            );
          })}
        </div>
        <div key={lang} lang={lang} className="grid gap-4 p-5">
          <Field label={t('titleField')} value={f.translations[lang]?.title ?? ''} onChange={setTr('title')} placeholder={f.title} maxLength={120} optional />
          <Field label={t('summary')} value={f.translations[lang]?.summary ?? ''} onChange={setTr('summary')} placeholder={f.summary} maxLength={300} optional />
          <TextareaField label={t('descriptionField')} rows={5} value={f.translations[lang]?.description ?? ''} onChange={setTr('description')} optional />
        </div>
      </SectionCard>

      <SectionCard title={t('moneyTerms')} description={moneyLocked ? t('moneyLocked') : t('moneyHint')}>
        <div className="grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-4">
          <Field label={t('startingBid')} type="number" value={f.startingBid} onChange={set('startingBid')} error={errors.startingBid} disabled={moneyLocked} />
          <Field label={t('minIncrement')} type="number" value={f.minIncrement} onChange={set('minIncrement')} error={errors.minIncrement} disabled={moneyLocked} />
          <Field label={t('registrationFee')} type="number" value={f.registrationFee} onChange={set('registrationFee')} error={errors.registrationFee} disabled={moneyLocked} hint={t('freeHint')} />
          <Field label={t('registrationGoal')} type="number" value={f.registrationGoal} onChange={set('registrationGoal')} error={errors.registrationGoal} disabled={moneyLocked} hint={t('goalHint')} />
        </div>
        <div className="border-t border-line px-5 py-4">
          <Checkbox disabled={moneyLocked} checked={f.requireEligibilityReview} onChange={(e) => setF((s) => ({ ...s, requireEligibilityReview: e.target.checked }))}
            label={t.rich('reviewLabel', { b: (c) => <b className="text-indigo-ink">{c}</b> })} />
        </div>
      </SectionCard>

      <SectionCard title={t('scheduleTitle')} description={scheduleLocked ? t('scheduleLocked') : t('scheduleHint')}>
        <div className="grid gap-4 p-5 sm:grid-cols-3">
          <Field label={t('opens')} type="datetime-local" value={f.startsAt} onChange={set('startsAt')} error={errors.startsAt} disabled={scheduleLocked} />
          <Field label={t('closes')} type="datetime-local" value={f.endsAt} onChange={set('endsAt')} error={errors.endsAt} disabled={scheduleLocked} />
          <Field label={t('registrationCloses')} type="datetime-local" optional value={f.registrationClosesAt} onChange={set('registrationClosesAt')} error={errors.registrationClosesAt} disabled={scheduleLocked} />
        </div>
      </SectionCard>
      <div className="flex justify-end"><Button size="lg" onClick={save} loading={busy}>{auction ? t('saveChanges') : t('createDraft')}</Button></div>
    </div>
  );
}

export function NewAuction() {
  const t = useTranslations('admin.auctions');
  const router = useRouter();
  return (
    <Gate any={['auctions.create']}>
      <Link href="/admin/auctions" className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-blue-700 hover:underline"><ArrowLeft className="size-4" aria-hidden />{t('title')}</Link>
      <AdminHeader title={t('newAuction')} description={t('newDescription')} />
      <AuctionForm onSaved={(a) => router.replace(`/admin/auctions/${a.id}`)} />
    </Gate>
  );
}

// ------------------------------------------------------------------ detail

function Photos({ a, onChange }: { a: AdminAuction; onChange: () => void }) {
  const t = useTranslations('admin.auctions');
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
    void run('order', () => adminService.reorderImages(a.id, ids), t('orderSaved'), onChange);
  };
  return (
    <SectionCard title={t('photos')} description={t('photosDescription', { count: images.length })} action={editable && <Button size="sm" variant="secondary" loading={busy === 'upload'} leadingIcon={<ImagePlus className="size-4" aria-hidden />} onClick={() => input.current?.click()}>{t('addPhotos')}</Button>}>
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={(e) => {
        const files = Array.from(e.target.files ?? []);
        e.target.value = '';
        if (files.length) void run('upload', () => adminService.uploadImages(a.id, files), t('photosAdded', { count: files.length }), onChange);
      }} />
      {images.length === 0 ? <p className="px-5 py-8 text-center text-sm text-ink-muted">{t('noPhotos')}</p> : (
        <ul className="grid grid-cols-2 gap-3 p-5 sm:grid-cols-3 lg:grid-cols-4">
          {images.map((img, i) => (
            <li key={img.id} className="group relative overflow-hidden rounded-xl border border-line bg-paper-deep">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={img.url} alt={t('photoN', { n: i + 1 })} className="aspect-square w-full object-cover" />
              {i === 0 && <span className="absolute left-2 top-2 rounded-full bg-marigold-400 px-2 py-0.5 text-[0.7rem] font-bold text-indigo-deep">{t('cover')}</span>}
              {editable && (
                <div className="absolute inset-x-0 bottom-0 flex justify-between bg-indigo-deep/70 p-1.5 text-white">
                  <span className="flex gap-1">
                    <button type="button" onClick={() => move(i, -1)} disabled={i === 0} className="rounded px-2 text-sm disabled:opacity-40" aria-label={t('moveEarlier')}>←</button>
                    <button type="button" onClick={() => move(i, 1)} disabled={i === images.length - 1} className="rounded px-2 text-sm disabled:opacity-40" aria-label={t('moveLater')}>→</button>
                  </span>
                  <button type="button" onClick={() => run(`rm-${img.id}`, () => adminService.removeImage(a.id, img.id), t('photoRemoved'), onChange)} className="rounded p-1 hover:bg-coral-500" aria-label={t('removePhoto')}><Trash2 className="size-4" aria-hidden /></button>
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
  const t = useTranslations('admin.auctions');
  const fmt = useDateFormat();
  const { can } = useAdmin();
  const [page, setPage] = useState(1);
  const bids = useFetch(() => adminService.auctionBids(a.id, page), [a.id, page]);
  usePolling(() => { void bids.reload(); }, a.status === 'LIVE' ? 5000 : null);
  const [voiding, setVoiding] = useState<string | null>(null);
  return (
    <Gate any={['bids.read']}>
      <SectionCard title={t('biddingHistory')} description={a.status === 'LIVE' ? t('liveRefresh') : t('bidCount', { count: a.bidCount })}>
        <DataTable rows={bids.data?.items} loading={bids.loading} error={bids.error} onRetry={bids.reload}
          empty={<p className="px-5 py-8 text-center text-sm text-ink-muted">{t('noBids')}</p>}
          columns={[
            { key: 'seq', header: '#', cell: (b) => <span className="tabular font-bold">{b.sequence}</span> },
            { key: 'amount', header: t('amount'), cell: (b) => <span className={b.void ? 'tabular line-through text-ink-muted' : 'tabular font-bold'}>{etb(b.amount)}{b.id === a.currentBidId && !b.void && <span className="ml-2 rounded-full bg-leaf-50 px-2 text-xs text-leaf-700">{t('leading')}</span>}</span> },
            { key: 'bidder', header: t('bidder'), cell: (b) => <span><b>{t('bidderN', { number: b.registration.bidderNumber })}</b><span className="block text-xs text-ink-muted">{b.user.fullName} · {b.user.phone}</span></span> },
            { key: 'time', header: t('time'), hideOnMobile: true, cell: (b) => <span className="text-xs tabular">{fmt.dateTime(b.createdAt)}</span> },
            { key: 'void', header: '', cell: (b) => b.void ? <span className="text-xs text-coral-700">{t('voided', { reason: b.void.reason })}</span>
              : can('bids.void') && ['LIVE', 'PAUSED', 'CLOSED'].includes(a.status) ? <Button size="sm" variant="dangerOutline" onClick={(e) => { e.stopPropagation(); setVoiding(b.id); }}>{t('requestVoid')}</Button> : null },
          ]} />
        {bids.data && <Pagination page={page} limit={50} total={bids.data.total} onPage={setPage} />}
      </SectionCard>
      <ActionDialog open={!!voiding} onClose={() => setVoiding(null)} title={t('voidTitle')} description={t('voidDescription')}
        fields={[{ name: 'reason', label: t('reason'), type: 'textarea', required: true }]} submitLabel={t('sendForApproval')} variant="danger"
        onSubmit={async (v) => { await adminService.voidBid(voiding!, v.reason); onChange(); }} />
    </Gate>
  );
}

function RegistrationsPanel({ a }: { a: AdminAuction }) {
  const t = useTranslations('admin.auctions');
  const regs = useFetch(() => adminService.registrations({ auctionId: a.id, limit: 50 }), [a.id]);
  return (
    <Gate any={['registrations.read']}>
      <SectionCard title={t('registrations')} description={t('registrationsDescription')}>
        <DataTable rows={regs.data?.items} loading={regs.loading} error={regs.error}
          empty={<p className="px-5 py-8 text-center text-sm text-ink-muted">{t('noRegistrations')}</p>}
          columns={[
            { key: 'n', header: t('bidder'), cell: (r: any) => <b className="tabular">#{r.bidderNumber}</b> },
            { key: 'who', header: t('customer'), cell: (r: any) => <span><b>{r.user.fullName}</b><span className="block text-xs text-ink-muted">{r.user.phone}</span></span> },
            { key: 'status', header: t('status'), cell: (r: any) => <StatusBadge status={r.status} /> },
            { key: 'pay', header: t('payment'), hideOnMobile: true, cell: (r: any) => r.payments[0] ? <span className="text-xs"><StatusBadge status={r.payments[0].status} context="payment" /> <span className="font-mono">{r.payments[0].reference}</span></span> : <span className="text-xs text-ink-muted">{t('noneYet')}</span> },
            { key: 'outcome', header: t('outcome'), hideOnMobile: true, cell: (r: any) => r.outcome ? <b className={r.outcome === 'WON' ? 'text-leaf-700' : 'text-ink-muted'}>{r.outcome === 'WON' ? t('winner') : t('unsuccessful')}</b> : '—' },
          ]} />
      </SectionCard>
    </Gate>
  );
}

export function AdminAuctionDetail({ id }: { id: string }) {
  const t = useTranslations('admin.auctions');
  const ta = useTranslations('admin.approvals.types');
  const tc = useTranslations('auctions.conditions');
  const statusLabel = useStatusLabel();
  const fmt = useDateFormat();
  const { can } = useAdmin();
  const toast = useToast();
  const { data: a, error, loading, reload, setData } = useFetch(() => adminService.auction(id), [id]);
  const [tab, setTab] = useState<'overview' | 'edit' | 'registrations' | 'bids'>('overview');
  const [dialog, setDialog] = useState<null | 'pause' | 'close' | 'cancel' | 'resume'>(null);
  const { busy, run } = useAction();
  usePolling(() => { void reload(); }, a?.status === 'LIVE' ? 10000 : null);
  if (loading && !a) return <Skeleton className="h-96" />;
  if (error || !a) return <ErrorState message={error ?? t('notFound')} onRetry={reload} />;

  const act = (action: Parameters<typeof adminService.auctionAction>[1], label: string, body?: unknown) =>
    run(action, () => adminService.auctionAction(id, action, body), label, reload);

  return (
    <Gate any={['auctions.read']}>
      <Link href="/admin/auctions" className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-blue-700 hover:underline"><ArrowLeft className="size-4" aria-hidden />{t('title')}</Link>
      <AdminHeader title={a.title} description={a.summary}
        action={<>
          {a.status === 'DRAFT' && can('auctions.publish') && <Button onClick={() => act('publish', t('published'))} loading={busy === 'publish'} leadingIcon={<Rocket className="size-4" aria-hidden />}>{t('publish')}</Button>}
          {a.status === 'PUBLISHED' && can('auctions.publish') && <Button onClick={() => act('open', t('opened'))} loading={busy === 'open'} leadingIcon={<Play className="size-4" aria-hidden />} disabled={a.confirmedRegistrations < a.registrationGoal}>{t('openBidding')}</Button>}
          {a.status === 'LIVE' && can('auctions.control') && <Button variant="secondary" onClick={() => setDialog('pause')} leadingIcon={<Pause className="size-4" aria-hidden />}>{t('pause')}</Button>}
          {a.status === 'PAUSED' && can('auctions.control') && <Button onClick={() => setDialog('resume')} leadingIcon={<Play className="size-4" aria-hidden />}>{t('resume')}</Button>}
          {['LIVE', 'PAUSED'].includes(a.status) && can('auctions.control') && <Button variant="secondary" onClick={() => setDialog('close')} leadingIcon={<Square className="size-4" aria-hidden />}>{t('closeNow')}</Button>}
          {a.status === 'CLOSED' && can('auctions.results') && <Button onClick={() => act('finalize', t('finalized'))} loading={busy === 'finalize'} leadingIcon={<Trophy className="size-4" aria-hidden />}>{t('finalize')}</Button>}
          {!['COMPLETED', 'CANCELLED'].includes(a.status) && can('auctions.cancel') && !a.pendingApproval && <Button variant="dangerOutline" onClick={() => setDialog('cancel')}>{t('cancelAuction')}</Button>}
        </>} />

      <div className="mb-6 flex flex-wrap items-center gap-3">
        <StatusBadge status={a.status} />
        {a.pendingApproval && <span className="rounded-full bg-marigold-300/40 px-3 py-0.5 text-xs font-bold text-[#7a5200]">{t('waitingApproval', { type: ta.has(a.pendingApproval.type as never) ? ta(a.pendingApproval.type as never) : a.pendingApproval.type })}</span>}
        {!!a.openDisputes && <Link href="/admin/disputes" className="rounded-full bg-coral-50 px-3 py-0.5 text-xs font-bold text-coral-700">{t('openDisputes', { count: a.openDisputes })}</Link>}
      </div>

      <Tabs label={t('sections')} value={tab} onChange={setTab} tabs={[
        { value: 'overview', label: t('overview') },
        ...(can('auctions.edit') ? [{ value: 'edit' as const, label: t('edit') }] : []),
        { value: 'registrations', label: t('registrations'), count: a.registrationCount },
        { value: 'bids', label: t('bids'), count: a.bidCount },
      ]} />
      <div className="mt-6 space-y-6">
        {tab === 'overview' && (
          <>
            <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
              <SectionCard title={t('keyFacts')}>
                <dl className="grid grid-cols-2 gap-5 p-5 sm:grid-cols-3">
                  <Detail label={t('startingBid')}>{etb(a.startingBid)}</Detail>
                  <Detail label={t('increment')}>{etb(a.minIncrement)}</Detail>
                  <Detail label={t('registrationFee')}>{etb(a.registrationFee)}</Detail>
                  <Detail label={t('leadingBid')}>{etb(a.currentBidAmount)}</Detail>
                  <Detail label={t('bids')}>{a.bidCount}</Detail>
                  <Detail label={t('condition')}>{tc(a.condition)}</Detail>
                  <Detail label={t('opens')}>{fmt.dateTime(a.startsAt)}</Detail>
                  <Detail label={t('closes')}>{fmt.dateTime(a.endsAt)}</Detail>
                  <Detail label={t('createdBy')}>{a.createdBy?.fullName}</Detail>
                </dl>
                <div className="border-t border-line p-5"><GoalBar confirmed={a.confirmedRegistrations} goal={a.registrationGoal} /></div>
              </SectionCard>
              <SectionCard title={t('results')}>
                <div className="p-5">
                  {a.status === 'COMPLETED' ? (a.winner ? (
                    <div className="rounded-xl bg-leaf-50 p-4">
                      <p className="flex items-center gap-2 font-bold text-leaf-700"><Trophy className="size-5" aria-hidden />{t('winningBid', { amount: etb(a.winningAmount) })}</p>
                      <p className="mt-1 text-sm">{a.winner.fullName} · {a.winner.phone} · {a.winner.email}</p>
                    </div>
                  ) : <p className="text-sm text-ink-soft">{t('noValidBids')}</p>)
                    : <p className="text-sm text-ink-soft">{a.status === 'CLOSED' ? t('closedHint') : t('resultsHint')}</p>}
                  {a.registrationStats && (
                    <ul className="mt-4 space-y-1 text-sm">{Object.entries(a.registrationStats).map(([k, v]) => <li key={k} className="flex justify-between"><span className="text-ink-soft">{statusLabel(k)}</span><b className="tabular">{v}</b></li>)}</ul>
                  )}
                </div>
              </SectionCard>
            </div>
            <Photos a={a} onChange={reload} />
          </>
        )}
        {tab === 'edit' && <AuctionForm key={a.updatedAt as unknown as string} auction={a} onSaved={(u) => { setData({ ...a, ...u }); void reload(); toast.success(t('saved')); }} />}
        {tab === 'registrations' && <RegistrationsPanel a={a} />}
        {tab === 'bids' && <BidsPanel a={a} onChange={reload} />}
      </div>

      <ActionDialog open={dialog === 'pause'} onClose={() => setDialog(null)} title={t('pauseTitle')} fields={[{ name: 'reason', label: t('auditReason'), type: 'textarea', required: true }]} submitLabel={t('pause')} onSubmit={async (v) => { await adminService.auctionAction(id, 'pause', v); void reload(); }} />
      <ActionDialog open={dialog === 'resume'} onClose={() => setDialog(null)} title={t('resumeTitle')} description={t('resumeDescription')} fields={[{ name: 'endsAt', label: t('newClosing'), type: 'datetime-local', defaultValue: toLocalInput(a.endsAt) }]} submitLabel={t('resume')} onSubmit={async (v) => { await adminService.auctionAction(id, 'resume', v.endsAt && v.endsAt !== new Date(a.endsAt).toISOString() ? v : {}); void reload(); }} />
      <ActionDialog open={dialog === 'close'} onClose={() => setDialog(null)} title={t('closeTitle')} fields={[{ name: 'reason', label: t('reason'), type: 'textarea', required: true }]} submitLabel={t('closeSubmit')} variant="danger" onSubmit={async (v) => { await adminService.auctionAction(id, 'close', v); void reload(); }} />
      <ActionDialog open={dialog === 'cancel'} onClose={() => setDialog(null)} title={t('cancelTitle')}
        description={a.confirmedRegistrations || a.bidCount ? t('cancelNeedsApproval') : t('cancelImmediate')}
        fields={[{ name: 'reason', label: t('cancelReason'), type: 'textarea', required: true }]} submitLabel={t('cancelAuction')} variant="danger"
        onSubmit={async (v) => { const r = await adminService.auctionAction(id, 'cancel', v); toast.success(r.approvalRequired ? t('sentForApproval') : t('cancelled')); void reload(); }} />
    </Gate>
  );
}
