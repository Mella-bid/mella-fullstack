import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, ApiError, SESSION_EXPIRED_EVENT } from '@/lib/api';

const json = (status: number, body?: unknown) => new Response(body === undefined ? '' : JSON.stringify(body), { status });

describe('api client', () => {
  const fetchMock = vi.fn();
  beforeEach(() => { vi.stubGlobal('fetch', fetchMock); fetchMock.mockReset(); });
  afterEach(() => vi.unstubAllGlobals());

  it('sends cookies, never stores tokens in web storage', async () => {
    fetchMock.mockResolvedValueOnce(json(200, { ok: true }));
    await api('/health');
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ credentials: 'include', method: 'GET' });
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });

  it('refreshes once on TOKEN_EXPIRED and retries the request', async () => {
    fetchMock
      .mockResolvedValueOnce(json(401, { code: 'TOKEN_EXPIRED', message: 'expired' }))
      .mockResolvedValueOnce(json(200, { ok: true }))
      .mockResolvedValueOnce(json(200, { data: 1 }));
    await expect(api('/profile')).resolves.toEqual({ data: 1 });
    expect(fetchMock.mock.calls.map((c) => c[0])).toEqual(['/api/v1/profile', '/api/v1/auth/refresh', '/api/v1/profile']);
  });

  it('shares a single refresh between concurrent requests', async () => {
    let profileCalls = 0;
    fetchMock.mockImplementation(async (url: string) => {
      if (url.endsWith('/auth/refresh')) return json(200, { ok: true });
      profileCalls++;
      return profileCalls <= 2 ? json(401, { code: 'TOKEN_EXPIRED' }) : json(200, { ok: true });
    });
    await Promise.all([api('/profile'), api('/profile')]);
    expect(fetchMock.mock.calls.filter((c) => String(c[0]).endsWith('/auth/refresh'))).toHaveLength(1);
  });

  it('waits and retries when another tab renewed the session first, without signalling expiry', async () => {
    vi.useFakeTimers();
    const onExpired = vi.fn();
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired);
    fetchMock
      .mockResolvedValueOnce(json(401, { code: 'TOKEN_EXPIRED' }))
      .mockResolvedValueOnce(json(409, { code: 'REFRESH_RACE' }))
      .mockResolvedValueOnce(json(200, { data: 2 }));
    const result = api('/profile');
    await vi.runAllTimersAsync();
    await expect(result).resolves.toEqual({ data: 2 });
    expect(onExpired).not.toHaveBeenCalled();
    window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
    vi.useRealTimers();
  });

  it('signals session expiry when refresh fails', async () => {
    const onExpired = vi.fn();
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired);
    fetchMock
      .mockResolvedValueOnce(json(401, { code: 'UNAUTHENTICATED', message: 'x' }))
      .mockResolvedValueOnce(json(401, { code: 'UNAUTHENTICATED' }));
    await expect(api('/profile')).rejects.toBeInstanceOf(ApiError);
    expect(onExpired).toHaveBeenCalledTimes(1);
    window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
  });

  it('does not try to refresh for /auth calls (bad credentials)', async () => {
    fetchMock.mockResolvedValueOnce(json(401, { code: 'INVALID_CREDENTIALS', message: 'Wrong details' }));
    await expect(api('/auth/login', { method: 'POST', body: {} })).rejects.toMatchObject({ status: 401, message: 'Wrong details' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('refreshes for "who am I" once the access token has lapsed, so a returning visitor stays signed in', async () => {
    fetchMock
      .mockResolvedValueOnce(json(401, { code: 'UNAUTHENTICATED', message: 'no access token' }))
      .mockResolvedValueOnce(json(200, { ok: true }))
      .mockResolvedValueOnce(json(200, { user: { id: 'u1' } }));
    await expect(api('/auth/me')).resolves.toEqual({ user: { id: 'u1' } });
    expect(fetchMock.mock.calls.map((c) => c[0])).toEqual(['/api/v1/auth/me', '/api/v1/auth/refresh', '/api/v1/auth/me']);
  });

  it('turns network failures into a friendly ApiError', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('failed'));
    await expect(api('/x')).rejects.toMatchObject({ code: 'NETWORK', status: 0 });
  });

  it('exposes field errors', async () => {
    fetchMock.mockResolvedValueOnce(json(400, { message: ['Email taken'], fieldErrors: { email: ['Email taken'] } }));
    await expect(api('/auth/register', { method: 'POST', body: {} })).rejects.toMatchObject({ fieldErrors: { email: ['Email taken'] } });
  });
});
