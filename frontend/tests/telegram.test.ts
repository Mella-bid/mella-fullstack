import { describe, expect, it } from 'vitest';
import {
  auctionStartParam, classifyLink, isRootPath, isTelegramLaunch, miniAppLink, parentRoot,
  shouldOfferHomeScreen, startParamPath, stripTelegramHash, telegramShareUrl,
} from '@/lib/telegram';
import { haptic, telegramWebApp } from '@/lib/telegram-runtime';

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

describe('Telegram sharing and shortcuts', () => {
  const id = '3f2b8c1e-9a4d-4e6b-8c2a-1d5e7f9a0b3c';

  it('builds a share link that opens the Mini App straight on an auction', () => {
    expect(auctionStartParam(id)).toBe(`auction_${id}`);
    expect(miniAppLink()).toBe('https://t.me/MellaBidsBot?startapp');
    expect(miniAppLink(auctionStartParam(id))).toBe(`https://t.me/MellaBidsBot?startapp=auction_${id}`);
    const share = new URL(telegramShareUrl(miniAppLink(auctionStartParam(id)), 'MacBook on Mella'));
    expect(share.origin + share.pathname).toBe('https://t.me/share/url');
    expect(share.searchParams.get('url')).toBe(`https://t.me/MellaBidsBot?startapp=auction_${id}`);
    expect(share.searchParams.get('text')).toBe('MacBook on Mella');
  });

  it('opens only well-formed auction links from a start parameter', () => {
    expect(startParamPath(`auction_${id}`)).toBe(`/auctions/${id}`);
    expect(startParamPath(`auction_${id.toUpperCase()}`)).toBe(`/auctions/${id}`);
    for (const bad of [undefined, null, '', 'promo', 'auction_123', `auction_${id}/../admin`, `xauction_${id}`]) {
      expect(startParamPath(bad)).toBeNull();
    }
  });

  it('offers the home-screen shortcut only where it can be added and is missing', () => {
    expect(shouldOfferHomeScreen('missed')).toBe(true);
    expect(shouldOfferHomeScreen('unknown')).toBe(true);
    expect(shouldOfferHomeScreen('added')).toBe(false);
    expect(shouldOfferHomeScreen('unsupported')).toBe(false);
  });

  it('does nothing outside Telegram (haptics and the WebApp object are no-ops)', () => {
    delete document.documentElement.dataset.telegram;
    expect(telegramWebApp()).toBeNull();
    expect(() => { haptic.success(); haptic.error(); haptic.tap(); }).not.toThrow();
  });
});
