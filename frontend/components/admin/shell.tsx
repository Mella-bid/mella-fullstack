'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import {
  BarChart3, Building2, CheckSquare, ClipboardCheck, FileClock, Gavel, KeyRound, LayoutDashboard, LogOut, Menu, Receipt, RotateCcw,
  Scale, Settings, ShieldCheck, UserCog, Users, X,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import { LogoMark } from '@/components/brand/logo';
import { Button, buttonStyles } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { PasswordField } from '@/components/ui/field';
import { Card, EmptyState, FormAlert, Skeleton } from '@/components/ui/primitives';
import { AdminProvider, useAdmin } from '@/hooks/use-admin';
import { useAuth } from '@/hooks/use-auth';
import { useEnumLabel } from '@/components/ui/status';
import { useToast } from '@/hooks/use-toast';
import { applyApiErrors, errorMessage } from '@/lib/forms';
import { localizePath } from '@/i18n/routing';
import { setReauthHandler } from '@/lib/reauth';
import { cn } from '@/lib/utils';
import { passwordChangeSchema, type PasswordChangeValues } from '@/lib/validation';
import { adminService } from '@/services/admin';
import { profileService } from '@/services/profile';

interface NavItem { href: string; label: string; icon: typeof Gavel; perms?: string[]; exact?: boolean }
// Labels are keys in admin.nav.
const SECTIONS: { title: string; items: NavItem[] }[] = [
  { title: 'workspace', items: [
    { href: '/admin', label: 'overview', icon: LayoutDashboard, exact: true },
    { href: '/admin/tasks', label: 'tasks', icon: CheckSquare },
    { href: '/admin/approvals', label: 'approvals', icon: ClipboardCheck },
  ] },
  { title: 'auctions', items: [
    { href: '/admin/auctions', label: 'auctions', icon: Gavel, perms: ['auctions.read'] },
    { href: '/admin/disputes', label: 'disputes', icon: Scale, perms: ['disputes.read'] },
  ] },
  { title: 'customers', items: [
    { href: '/admin/registrations', label: 'registrations', icon: ShieldCheck, perms: ['registrations.read'] },
    { href: '/admin/customers', label: 'customers', icon: Users, perms: ['customers.read'] },
  ] },
  { title: 'finance', items: [
    { href: '/admin/payments', label: 'payments', icon: Receipt, perms: ['payments.read'] },
    { href: '/admin/refunds', label: 'refunds', icon: RotateCcw, perms: ['refunds.read'] },
    { href: '/admin/reports', label: 'reports', icon: BarChart3, perms: ['reports.read'] },
  ] },
  { title: 'administration', items: [
    { href: '/admin/staff', label: 'staff', icon: UserCog, perms: ['staff.read'] },
    { href: '/admin/departments', label: 'departments', icon: Building2 },
    { href: '/admin/roles', label: 'roles', icon: KeyRound, perms: ['staff.read'] },
    { href: '/admin/audit', label: 'audit', icon: FileClock, perms: ['audit.read'] },
    { href: '/admin/settings', label: 'settings', icon: Settings, perms: ['settings.manage'] },
  ] },
];

/** Password re-confirmation for sensitive actions; registered as the global re-auth handler. */
function ReauthHost() {
  const t = useTranslations('admin.shell');
  const tc = useTranslations('admin.common');
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const resolver = useRef<((ok: boolean) => void) | null>(null);

  useEffect(() => {
    setReauthHandler(() => new Promise<boolean>((resolve) => { resolver.current = resolve; setPassword(''); setError(null); setOpen(true); }));
    return () => setReauthHandler(null);
  }, []);

  const finish = (ok: boolean) => { setOpen(false); resolver.current?.(ok); resolver.current = null; };
  async function confirm() {
    setBusy(true); setError(null);
    try { await adminService.reauth(password); finish(true); }
    catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  }
  return (
    <Dialog open={open} onClose={() => finish(false)} title={t('reauthTitle')} description={t('reauthDescription')}>
      <form onSubmit={(e) => { e.preventDefault(); void confirm(); }} className="space-y-4">
        {error && <FormAlert>{error}</FormAlert>}
        <PasswordField label={t('password')} autoComplete="current-password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} />
        <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => finish(false)}>{tc('cancel')}</Button><Button type="submit" loading={busy}>{tc('confirm')}</Button></div>
      </form>
    </Dialog>
  );
}

function PasswordGate({ onDone }: { onDone: () => void }) {
  const t = useTranslations('admin.shell');
  const toast = useToast();
  const [formError, setFormError] = useState<string | null>(null);
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm<PasswordChangeValues>({ resolver: zodResolver(passwordChangeSchema), defaultValues: { currentPassword: '', newPassword: '', confirmPassword: '' } });
  async function submit(v: PasswordChangeValues) {
    setFormError(null);
    try { await profileService.changePassword(v); toast.success(t('gateDone')); onDone(); }
    catch (e) { if (!applyApiErrors(e, setError)) setFormError(errorMessage(e)); }
  }
  return (
    <div className="grid min-h-dvh place-items-center bg-indigo-ink p-4">
      <Card className="w-full max-w-md p-6 sm:p-8">
        <LogoMark className="size-10" />
        <h1 className="display-wide mt-4 text-2xl font-extrabold">{t('gateTitle')}</h1>
        <p className="mt-1 text-sm text-ink-soft">{t('gateBody')}</p>
        <form onSubmit={handleSubmit(submit)} noValidate className="mt-6 space-y-4">
          {formError && <FormAlert>{formError}</FormAlert>}
          <PasswordField label={t('temporaryPassword')} autoComplete="current-password" error={errors.currentPassword?.message} {...register('currentPassword')} />
          <PasswordField label={t('newPassword')} autoComplete="new-password" hint={t('passwordHint')} error={errors.newPassword?.message} {...register('newPassword')} />
          <PasswordField label={t('confirmPassword')} autoComplete="new-password" error={errors.confirmPassword?.message} {...register('confirmPassword')} />
          <Button type="submit" loading={isSubmitting} className="w-full">{t('saveContinue')}</Button>
        </form>
      </Card>
    </div>
  );
}

function Frame({ children }: { children: ReactNode }) {
  const t = useTranslations('admin.shell');
  const tn = useTranslations('admin.nav');
  const enumLabel = useEnumLabel();
  const locale = useLocale();
  const { me, can, status, reload } = useAdmin();
  const { logout } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [drawer, setDrawer] = useState(false);
  const [approvals, setApprovals] = useState(0);

  const loadCounts = useCallback(() => {
    adminService.dashboard().then((d) => setApprovals(d.myWork.approvalsWaiting)).catch(() => undefined);
  }, []);
  useEffect(() => { if (status === 'ready' && !me?.user.mustChangePassword) loadCounts(); }, [status, me, loadCounts, pathname]);
  useEffect(() => { setDrawer(false); }, [pathname]);

  if (status === 'loading') return <div className="min-h-dvh bg-paper p-6"><Skeleton className="h-10 w-48" /><Skeleton className="mt-6 h-64 w-full max-w-4xl" /></div>;
  if (status !== 'ready' || !me) {
    return (
      <div className="grid min-h-dvh place-items-center bg-paper p-4">
        <Card className="w-full max-w-lg">
          <EmptyState icon={<ShieldCheck className="size-7" aria-hidden />} title={status === 'forbidden' ? t('forbiddenTitle') : t('errorTitle')}>
            <p>{status === 'forbidden' ? t('forbiddenBody') : t('errorBody')}</p>
            <Link href="/dashboard" className={buttonStyles('primary', 'md', 'mt-4')}>{t('toDashboard')}</Link>
          </EmptyState>
        </Card>
      </div>
    );
  }
  if (me.user.mustChangePassword) return <PasswordGate onDone={() => void reload()} />;

  const isActive = (i: NavItem) => (i.exact ? pathname === i.href : pathname === i.href || pathname.startsWith(`${i.href}/`));
  const nav = (
    <div className="flex h-full flex-col text-blue-100">
      <Link href="/admin" className="flex items-center gap-2.5 px-5 pb-5 pt-5">
        <LogoMark />
        <span className="leading-none"><span className="display-wide block font-display text-xl font-extrabold text-white">mella</span><span className="text-[0.68rem] font-semibold uppercase tracking-[0.16em] text-marigold-300">{t('workspace')}</span></span>
      </Link>
      <nav aria-label={t('label')} className="flex-1 space-y-5 overflow-y-auto px-3 pb-4">
        {SECTIONS.map((s) => {
          const items = s.items.filter((i) => !i.perms || can(...i.perms));
          if (!items.length) return null;
          return (
            <div key={s.title}>
              <p className="px-3 pb-1.5 text-[0.68rem] font-bold uppercase tracking-[0.14em] text-blue-300/70">{tn(s.title as 'workspace')}</p>
              <ul className="space-y-0.5">
                {items.map((i) => {
                  const active = isActive(i);
                  return (
                    <li key={i.href}>
                      <Link href={i.href} aria-current={active ? 'page' : undefined} className={cn('flex items-center gap-3 rounded-lg px-3 py-2 text-[0.92rem] font-semibold transition-colors', active ? 'bg-white/12 text-white shadow-[inset_3px_0_0_var(--color-marigold-400)]' : 'hover:bg-white/6 hover:text-white')}>
                        <i.icon className="size-[1.1rem]" aria-hidden />{tn(i.label as 'overview')}
                        {i.href === '/admin/approvals' && approvals > 0 && <span className="ml-auto rounded-full bg-marigold-400 px-1.5 text-xs font-bold text-indigo-deep" aria-label={t('waiting', { count: approvals })}>{approvals}</span>}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </nav>
      <div className="border-t border-white/10 p-3">
        <div className="px-2 py-1.5">
          <p className="truncate text-sm font-bold text-white">{me.user.fullName}</p>
          <p className="truncate text-xs text-blue-200">{enumLabel('level', me.level)}{me.departments.length ? ` · ${me.departments.map((d) => d.name.split(' ')[0]).join(', ')}` : ''}</p>
        </div>
        <Link href="/dashboard/settings/security" className="mt-1 flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-semibold hover:bg-white/6 hover:text-white"><KeyRound className="size-4" aria-hidden />{t('myAccount')}</Link>
        <button type="button" onClick={async () => { await logout(); router.replace(localizePath('/login', locale)); }} className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-semibold hover:bg-coral-500/20 hover:text-white"><LogOut className="size-4" aria-hidden />{t('signOut')}</button>
      </div>
    </div>
  );

  return (
    <div className="min-h-dvh bg-paper lg:grid lg:grid-cols-[16rem_minmax(0,1fr)]">
      <aside className="sticky top-0 hidden h-dvh bg-indigo-ink lg:block">{nav}</aside>
      <div className="min-w-0">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 bg-indigo-ink px-4 text-white lg:hidden">
          <Link href="/admin" className="flex items-center gap-2 font-display font-extrabold"><LogoMark className="size-7" />{t('short')}</Link>
          <button type="button" onClick={() => setDrawer(true)} className="grid size-10 place-items-center rounded-lg hover:bg-white/10" aria-label={t('openMenu')} aria-expanded={drawer}><Menu className="size-5" aria-hidden /></button>
        </header>
        {drawer && (
          <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label={t('menu')}>
            <button type="button" className="absolute inset-0 bg-indigo-deep/60" onClick={() => setDrawer(false)} aria-label={t('closeMenu')} tabIndex={-1} />
            <div className="absolute inset-y-0 left-0 w-[17rem] max-w-[85%] animate-rise bg-indigo-ink">
              <button type="button" onClick={() => setDrawer(false)} className="absolute right-2 top-4 grid size-9 place-items-center rounded-lg text-white hover:bg-white/10" aria-label={t('closeMenu')}><X className="size-5" aria-hidden /></button>
              {nav}
            </div>
          </div>
        )}
        <main id="main" className="mx-auto w-full max-w-[90rem] px-4 py-6 sm:px-8 lg:py-10">{children}</main>
      </div>
      <ReauthHost />
    </div>
  );
}

/** The admin workspace frame. Every page inside re-checks permissions; the API is the real gate. */
export function AdminShell({ children }: { children: ReactNode }) {
  const t = useTranslations('admin.shell');
  const locale = useLocale();
  const { status, user } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  useEffect(() => { if (status === 'unauthenticated') router.replace(`${localizePath('/login', locale)}?next=${encodeURIComponent(pathname)}`); }, [status, pathname, router, locale]);
  if (status !== 'authenticated' || !user) return <div className="min-h-dvh bg-paper p-6" role="status" aria-label={t('loading')}><Skeleton className="h-10 w-48" /></div>;
  return <AdminProvider><Frame>{children}</Frame></AdminProvider>;
}

