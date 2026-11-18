'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ApiError } from '@/lib/api';
import { adminService } from '@/services/admin';
import type { AdminMe } from '@/types/admin';

interface AdminContextValue {
  me: AdminMe | null;
  status: 'loading' | 'ready' | 'forbidden' | 'error';
  /** True when the user holds ANY of the given permissions. The API enforces this again on every call. */
  can: (...perms: string[]) => boolean;
  isHeadOf: (departmentKey: string) => boolean;
  reload: () => Promise<void>;
}

const AdminContext = createContext<AdminContextValue | null>(null);

export function AdminProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<AdminMe | null>(null);
  const [status, setStatus] = useState<AdminContextValue['status']>('loading');

  const load = useCallback(async () => {
    try {
      setMe(await adminService.me());
      setStatus('ready');
    } catch (e) {
      setStatus(e instanceof ApiError && e.status === 403 ? 'forbidden' : 'error');
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const value = useMemo<AdminContextValue>(() => {
    const perms = new Set(me?.permissions ?? []);
    return {
      me, status, reload: load,
      can: (...p) => p.some((x) => perms.has(x)),
      isHeadOf: (key) => !!me?.departments.some((d) => d.key === key && d.position === 'HEAD'),
    };
  }, [me, status, load]);

  return <AdminContext.Provider value={value}>{children}</AdminContext.Provider>;
}

export function useAdmin() {
  const ctx = useContext(AdminContext);
  if (!ctx) throw new Error('useAdmin must be used inside <AdminProvider>');
  return ctx;
}
