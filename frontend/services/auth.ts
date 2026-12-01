import { api } from '@/lib/api';
import type { User } from '@/types';
import type { LoginValues, RegisterValues } from '@/lib/validation';
import { normalizePhone, normalizeTelegram } from '@/lib/validation';

export const authService = {
  me: () => api<{ user: User }>('/auth/me').then((r) => r.user),
  login: (v: LoginValues) => api<{ user: User }>('/auth/login', { method: 'POST', body: v }).then((r) => r.user),
  register: (v: RegisterValues & { preferredLanguage?: string }) =>
    api<{ user: User }>('/auth/register', {
      method: 'POST',
      body: { ...v, phone: normalizePhone(v.phone), telegramUsername: normalizeTelegram(v.telegramUsername) },
    }).then((r) => r.user),
  logout: () => api<{ ok: true }>('/auth/logout', { method: 'POST' }),
};
