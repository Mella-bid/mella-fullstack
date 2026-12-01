import { api } from '@/lib/api';
import type { User } from '@/types';
import { normalizePhone, normalizeTelegram } from '@/lib/validation';

type UserResponse = { user: User };

export const profileService = {
  get: () => api<UserResponse>('/profile').then((r) => r.user),
  update: (v: { fullName?: string; telegramUsername?: string; preferredLanguage?: string }) =>
    api<UserResponse>('/profile', {
      method: 'PATCH',
      body: {
        ...(v.fullName !== undefined ? { fullName: v.fullName.trim() } : {}),
        ...(v.telegramUsername !== undefined ? { telegramUsername: normalizeTelegram(v.telegramUsername) } : {}),
        ...(v.preferredLanguage ? { preferredLanguage: v.preferredLanguage } : {}),
      },
    }).then((r) => r.user),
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
