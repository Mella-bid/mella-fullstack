import { vi } from 'vitest';
import type { User } from '@/types';

export const makeUser = (over: Partial<User> = {}): User => ({
  id: 'u1', fullName: 'Muluken Bekele', email: 'muluken@example.com', phone: '+251912345678', telegramUsername: null, telegramLinked: false,
  status: 'ACTIVE', emailVerified: false, phoneVerified: false, roles: ['CUSTOMER'], avatarUrl: null,
  createdAt: '2026-11-18T08:00:00.000Z', lastLoginAt: null, passwordChangedAt: '2026-11-18T08:00:00.000Z', mustChangePassword: false, isStaff: false, ...over,
});

export const router = { replace: vi.fn(), push: vi.fn(), prefetch: vi.fn(), back: vi.fn(), refresh: vi.fn() };
export let searchParams = new URLSearchParams();
export const setSearchParams = (q: string) => { searchParams = new URLSearchParams(q); };
