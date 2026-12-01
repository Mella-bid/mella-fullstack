import { describe, expect, it } from 'vitest';
import { classifyLink, isRootPath, isTelegramLaunch, parentRoot, stripTelegramHash } from '@/lib/telegram';

const ORIGIN = 'https://mella.example';

describe('Telegram Mini App helpers', () => {
  it('recognises the address Telegram opens, and nothing else', () => {
    expect(isTelegramLaunch('#tgWebAppData=query_id%3DAA&tgWebAppVersion=8.0&tgWebAppPlatform=android')).toBe(true);
    expect(isTelegramLaunch('', '?tgWebAppStartParam=promo')).toBe(true);
    expect(isTelegramLaunch('#main')).toBe(false);
    expect(isTelegramLaunch('', '?next=/dashboard')).toBe(false);
  });

  it('drops Telegram launch data from the address but keeps ordinary anchors', () => {
    expect(stripTelegramHash('#tgWebAppData=abc&tgWebAppVersion=8.0')).toBe('');
    expect(stripTelegramHash('#faq')).toBe('#faq');
  });

  it('shows the back button everywhere except on home pages', () => {
    for (const p of ['/', '/login', '/register', '/dashboard', '/admin', '/admin/']) expect(isRootPath(p)).toBe(true);
    for (const p of ['/auctions', '/auctions/42', '/dashboard/payments', '/admin/payments']) expect(isRootPath(p)).toBe(false);
  });

  it('sends the back button to the area’s home when there is no earlier page', () => {
    expect(parentRoot('/admin/payments/1')).toBe('/admin');
    expect(parentRoot('/dashboard/auctions/7')).toBe('/dashboard');
    expect(parentRoot('/auctions/7')).toBe('/');
  });

  it('opens other websites outside Telegram and keeps Mella links inside', () => {
    expect(classifyLink('https://telebirr.et/help', null, ORIGIN)).toEqual({ kind: 'external', url: 'https://telebirr.et/help' });
    expect(classifyLink('/terms', '_blank', ORIGIN)).toEqual({ kind: 'internal', path: '/terms' });
    expect(classifyLink('/auctions?phase=live', null, ORIGIN)).toEqual({ kind: 'default' });
    expect(classifyLink('mailto:support@mella.example', null, ORIGIN)).toEqual({ kind: 'default' });
    expect(classifyLink('tel:+251911000000', null, ORIGIN)).toEqual({ kind: 'default' });
  });
});
