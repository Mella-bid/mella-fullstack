import { api } from '@/lib/api';
import type { SessionInfo } from '@/types';

export const sessionsService = {
  list: () => api<SessionInfo[]>('/sessions'),
  revoke: (id: string) => api<{ ok: true }>(`/sessions/${id}`, { method: 'DELETE' }),
  revokeOthers: () => api<{ revoked: number }>('/sessions/revoke-others', { method: 'POST' }),
};
