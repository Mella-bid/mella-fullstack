import { api } from '@/lib/api';
import type { User } from '@/types';
import { normalizePhone } from '@/lib/validation';

type UserResponse = { user: User };

export const profileService = {
  get: () => api<UserResponse>('/profile').then((r) => r.user),
  update: (v: { fullName?: string; preferredLanguage?: string }) =>
    api<UserResponse>('/profile', { method: 'PATCH', body: { ...v, fullName: v.fullName?.trim() } }).then((r) => r.user),
  /** Links the Telegram account the Mini App runs in (Telegram signs `initData`; the API checks it). */
  linkTelegram: (initData: string) => api<UserResponse>('/profile/telegram', { method: 'POST', body: { initData } }).then((r) => r.user),
  setTelegramAlerts: (telegramAlerts: boolean) => api<UserResponse>('/profile', { method: 'PATCH', body: { telegramAlerts } }).then((r) => r.user),
  unlinkTelegram: () => api<UserResponse>('/profile/telegram', { method: 'DELETE' }).then((r) => r.user),
  sendEmailCode: () => api<{ ok: true }>('/profile/email/code', { method: 'POST' }),
  verifyEmail: (code: string) => api<UserResponse>('/profile/email/verify', { method: 'POST', body: { code } }).then((r) => r.user),
  changeEmail: (v: { newEmail: string; currentPassword: string }) =>
    api<UserResponse>('/profile/email', { method: 'PATCH', body: v }).then((r) => r.user),
  changePhone: (v: { newPhone: string; currentPassword: string }) =>
    api<UserResponse>('/profile/phone', { method: 'PATCH', body: { newPhone: normalizePhone(v.newPhone), currentPassword: v.currentPassword } }).then((r) => r.user),
  changePassword: (v: { currentPassword: string; newPassword: string; confirmPassword: string }) =>
    api<{ ok: true; otherSessionsSignedOut: number }>('/profile/password', { method: 'POST', body: v }),
  uploadAvatar: (file: File) => {
    const form = new FormData();
    form.append('avatar', file);
    return api<UserResponse>('/profile/avatar', { method: 'POST', form }).then((r) => r.user);
  },
  removeAvatar: () => api<UserResponse>('/profile/avatar', { method: 'DELETE' }).then((r) => r.user),
};
