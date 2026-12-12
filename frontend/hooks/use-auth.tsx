'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { SESSION_EXPIRED_EVENT } from '@/lib/api';
import { authService } from '@/services/auth';
import type { LoginValues, RegisterValues } from '@/lib/validation';
import type { User } from '@/types';

type Status = 'loading' | 'authenticated' | 'unauthenticated';

interface AuthContextValue {
  status: Status;
  user: User | null;
  login: (v: LoginValues) => Promise<User>;
  register: (v: RegisterValues & { preferredLanguage?: string }, telegram?: { initData: string; contact?: string }) => Promise<User>;
  logout: () => Promise<void>;
  setUser: (u: User) => void;
  /** Asks the API again who is signed in (e.g. after another tab signed in or out). */
  refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

/**
 * One provider for the whole site, in the root layout: the public pages, dashboard and admin all read the same
 * state, so signing in or out anywhere shows everywhere at once. Server-rendered pages never depend on who is
 * signed in (only the root layout reads the marker cookie, once per page load), so no stored page can show
 * an old sign-in state.
 *
 * `checkSession={false}` skips the first "who am I" call when the server already knows there is no session
 * (no session marker cookie): visitors who never signed in make no auth requests at all.
 */
export function AuthProvider({ children, checkSession = true }: { children: ReactNode; checkSession?: boolean }) {
  const [user, setUserState] = useState<User | null>(null);
  const [status, setStatus] = useState<Status>(checkSession ? 'loading' : 'unauthenticated');

  const setUser = useCallback((u: User) => { setUserState(u); setStatus('authenticated'); }, []);
  const clear = useCallback(() => { setUserState(null); setStatus('unauthenticated'); }, []);

  useEffect(() => {
    if (!checkSession) return;
    let cancelled = false;
    authService.me()
      .then((u) => { if (!cancelled) setUser(u); })
      .catch(() => { if (!cancelled) clear(); });
    return () => { cancelled = true; };
  }, [setUser, clear, checkSession]);

  const refresh = useCallback(async () => {
    try { setUser(await authService.me()); } catch { clear(); }
  }, [setUser, clear]);

  // The API client fires this when a refresh fails (session expired or revoked elsewhere).
  useEffect(() => {
    window.addEventListener(SESSION_EXPIRED_EVENT, clear);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, clear);
  }, [clear]);

  const login = useCallback(async (v: LoginValues) => { const u = await authService.login(v); setUser(u); return u; }, [setUser]);
  const register = useCallback(async (v: RegisterValues & { preferredLanguage?: string }, telegram?: { initData: string; contact?: string }) => { const u = await authService.register(v, telegram); setUser(u); return u; }, [setUser]);
  const logout = useCallback(async () => {
    try { await authService.logout(); } finally { clear(); }
  }, [clear]);

  const value = useMemo(() => ({ status, user, login, register, logout, setUser, refresh }), [status, user, login, register, logout, setUser, refresh]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
