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
  register: (v: RegisterValues & { preferredLanguage?: string }) => Promise<User>;
  logout: () => Promise<void>;
  setUser: (u: User) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUserState] = useState<User | null>(null);
  const [status, setStatus] = useState<Status>('loading');

  const setUser = useCallback((u: User) => { setUserState(u); setStatus('authenticated'); }, []);
  const clear = useCallback(() => { setUserState(null); setStatus('unauthenticated'); }, []);

  useEffect(() => {
    let cancelled = false;
    authService.me()
      .then((u) => { if (!cancelled) setUser(u); })
      .catch(() => { if (!cancelled) clear(); });
    return () => { cancelled = true; };
  }, [setUser, clear]);

  // The API client fires this when a refresh fails (session expired or revoked elsewhere).
  useEffect(() => {
    window.addEventListener(SESSION_EXPIRED_EVENT, clear);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, clear);
  }, [clear]);

  const login = useCallback(async (v: LoginValues) => { const u = await authService.login(v); setUser(u); return u; }, [setUser]);
  const register = useCallback(async (v: RegisterValues & { preferredLanguage?: string }) => { const u = await authService.register(v); setUser(u); return u; }, [setUser]);
  const logout = useCallback(async () => {
    try { await authService.logout(); } finally { clear(); }
  }, [clear]);

  const value = useMemo(() => ({ status, user, login, register, logout, setUser }), [status, user, login, register, logout, setUser]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
