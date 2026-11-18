import { NextRequest } from 'next/server';
import { describe, expect, it } from 'vitest';
import { middleware, config } from '@/middleware';

const req = (path: string, cookie?: string) =>
  new NextRequest(`http://localhost:3000${path}`, cookie ? { headers: { cookie } } : undefined);

describe('protected route middleware', () => {
  it('guards the dashboard and the admin workspace', () => expect(config.matcher).toEqual(['/dashboard/:path*', '/admin/:path*']));

  it('redirects anonymous visitors away from the admin workspace', () => {
    const res = middleware(req('/admin/payments'));
    expect(new URL(res.headers.get('location')!).searchParams.get('next')).toBe('/admin/payments');
  });

  it('redirects anonymous visitors to /login with a next parameter', () => {
    const res = middleware(req('/dashboard/settings/profile?tab=1'));
    expect(res.status).toBe(307);
    const url = new URL(res.headers.get('location')!);
    expect(url.pathname).toBe('/login');
    expect(url.searchParams.get('next')).toBe('/dashboard/settings/profile?tab=1');
  });

  it('lets visitors with the session marker through', () => {
    const res = middleware(req('/dashboard', 'mella_auth=1'));
    expect(res.headers.get('location')).toBeNull();
    expect(res.headers.get('x-middleware-next')).toBe('1');
  });
});
