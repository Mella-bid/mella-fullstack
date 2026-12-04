import { api } from '@/lib/api';
import type { User } from '@/types';
import type { LoginValues, RegisterValues, ResetValues } from '@/lib/validation';
import { normalizePhone } from '@/lib/validation';

export const authService = {
  me: () => api<{ user: User }>('/auth/me').then((r) => r.user),
  login: (v: LoginValues) => api<{ user: User }>('/auth/login', { method: 'POST', body: v }).then((r) => r.user),
  /** `telegram`: signing up inside the Mini App (the account is linked at once; a shared phone is verified). */
  register: (v: RegisterValues & { preferredLanguage?: string }, telegram?: { initData: string; contact?: string }) =>
    api<{ user: User }>('/auth/register', {
      method: 'POST',
      body: { ...v, phone: normalizePhone(v.phone), ...(telegram ? { telegramInitData: telegram.initData, telegramContact: telegram.contact } : {}) },
    }).then((r) => r.user),
  /** One-tap sign-in inside the Telegram Mini App (customers whose Telegram is linked). */
  telegramSignIn: (initData: string) =>
    api<{ user: User }>('/auth/telegram', { method: 'POST', body: { initData, rememberMe: true } }).then((r) => r.user),
  /** Always succeeds: the answer never says whether the account exists. */
  forgotPassword: (identifier: string) => api<{ ok: true }>('/auth/forgot-password', { method: 'POST', body: { identifier } }),
  resetPassword: (identifier: string, v: ResetValues) => api<{ ok: true }>('/auth/reset-password', { method: 'POST', body: { identifier, ...v } }),
  logout: () => api<{ ok: true }>('/auth/logout', { method: 'POST' }),
};
