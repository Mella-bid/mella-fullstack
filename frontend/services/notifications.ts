import { api } from '@/lib/api';
import type { NotificationPage } from '@/types';

export const notificationsService = {
  list: (page = 1, limit = 20) => api<NotificationPage>(`/notifications?page=${page}&limit=${limit}`),
  markRead: (id: string) => api<{ ok: true }>(`/notifications/${id}/read`, { method: 'POST' }),
  markAllRead: () => api<{ updated: number }>('/notifications/read-all', { method: 'POST' }),
};
