import { NextRequest } from 'next/server';
import { describe, expect, it } from 'vitest';
import { middleware, config } from '@/middleware';

const req = (path: string, cookie?: string, headers: Record<string, string> = {}) =>
  new NextRequest(`http://localhost:3000${path}`, { headers: { ...(cookie ? { cookie } : {}), ...headers } });

describe('protected route middleware', () => {
  it('runs on pages but not on the API proxy, Next.js internals or files', () => {
    const re = new RegExp(`^${config.matcher[0]}$`);
    expect(re.test('/dashboard')).toBe(true);
    expect(re.test('/am/auctions')).toBe(true);
    expect(re.test('/api/v1/auth/me')).toBe(false);
    expect(re.test('/_next/static/chunk.js')).toBe(false);
    expect(re.test('/icon.svg')).toBe(false);
  });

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

  it('sends anonymous visitors to the sign-in page in their saved language', () => {
    const res = middleware(req('/dashboard', 'NEXT_LOCALE=am'));
    expect(new URL(res.headers.get('location')!).pathname).toBe('/am/login');
  });

  it('sends a language-prefixed dashboard or admin address to the real page, keeping the language', () => {
    for (const [from, to] of [['/am/dashboard', '/dashboard'], ['/om/admin/payments', '/admin/payments'], ['/en/dashboard', '/dashboard']]) {
      const res = middleware(req(from, 'mella_auth=1'));
      expect(new URL(res.headers.get('location')!).pathname).toBe(to);
    }
    expect(middleware(req('/ti/dashboard')).headers.get('set-cookie')).toContain('NEXT_LOCALE=ti');
  });

  it('pins the admin workspace to English, but not the customer dashboard', () => {
    const admin = middleware(req('/admin/payments', 'mella_auth=1; NEXT_LOCALE=am'));
    expect(admin.headers.get('x-middleware-request-x-mella-area')).toBe('admin');
    const dash = middleware(req('/dashboard', 'mella_auth=1; NEXT_LOCALE=am'));
    expect(dash.headers.get('x-middleware-request-x-mella-area')).toBeNull();
  });

  it('lets visitors with the session marker through', () => {
    const res = middleware(req('/dashboard', 'mella_auth=1'));
    expect(res.headers.get('location')).toBeNull();
    expect(res.headers.get('x-middleware-next')).toBe('1');
  });
});

describe('language routing', () => {
  it('serves English without a prefix', () => {
    const res = middleware(req('/auctions', undefined, { 'accept-language': 'en' }));
    expect(res.headers.get('location')).toBeNull();
    expect(res.headers.get('x-middleware-rewrite')).toContain('/en/auctions');
  });

  it('serves a prefixed language directly', () => {
    const res = middleware(req('/ti/auctions'));
    expect(res.headers.get('location')).toBeNull();
  });

  it('sends a returning visitor to the language they chose', () => {
    const res = middleware(req('/auctions?category=1', 'NEXT_LOCALE=om'));
    const url = new URL(res.headers.get('location')!);
    expect(url.pathname).toBe('/om/auctions');
    expect(url.search).toBe('?category=1');
  });

  it('picks a first-time visitor’s language from the browser', () => {
    const res = middleware(req('/', undefined, { 'accept-language': 'am-ET,am;q=0.9,en;q=0.5' }));
    expect(new URL(res.headers.get('location')!).pathname).toBe('/am');
  });
});
