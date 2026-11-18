import { api } from '@/lib/api';
import type { ActivityItem, Page } from '@/types';

export const activityService = {
  list: (page = 1, limit = 20) => api<Page<ActivityItem>>(`/activity?page=${page}&limit=${limit}`),
};
