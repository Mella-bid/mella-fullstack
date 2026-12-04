import { api } from '@/lib/api';
import type { NotificationPage } from '@/types';

export const notificationsService = {
  list: (page = 1, limit = 20, lang = 'en') => api<NotificationPage>(`/notifications?page=${page}&limit=${limit}&lang=${lang}`),
  markRead: (id: string) => api<{ ok: true }>(`/notifications/${id}/read`, { method: 'POST' }),
  markAllRead: () => api<{ updated: number }>('/notifications/read-all', { method: 'POST' }),
};
