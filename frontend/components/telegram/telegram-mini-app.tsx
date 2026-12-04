'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import {
  classifyLink, isRootPath, isTelegramLaunch, parentRoot, startParamPath, stripTelegramHash,
  TELEGRAM_SCRIPT, TELEGRAM_SESSION_KEY, type TelegramWebApp,
} from '@/lib/telegram';
import { stripLocale } from '@/i18n/routing';
import { TELEGRAM_READY_EVENT } from '@/lib/telegram-runtime';

const BRAND_NAVY = '#0c0f2e';

function readSession(): boolean {
  try { return sessionStorage.getItem(TELEGRAM_SESSION_KEY) === '1'; } catch { return false; }
}
function writeSession() {
  try { sessionStorage.setItem(TELEGRAM_SESSION_KEY, '1'); } catch { /* private mode: detection still works for this page */ }
}

/** Loads Telegram's script once and resolves with its WebApp object. */
function loadTelegram(): Promise<TelegramWebApp | null> {
  if (window.Telegram?.WebApp) return Promise.resolve(window.Telegram.WebApp);
  return new Promise((resolve) => {
    const script = document.createElement('script');
    script.src = TELEGRAM_SCRIPT;
    script.async = true;
    script.onload = () => resolve(window.Telegram?.WebApp ?? null);
    script.onerror = () => resolve(null);
    document.head.appendChild(script);
  });
}

/**
 * Makes the site feel native when opened as the @MellaBidsBot Mini App (Telegram phone and desktop apps):
 * full height, Telegram's back button, and outside links opened in the phone's browser. Sign-in is the
 * normal website sign-in. On an ordinary browser this renders nothing and loads nothing.
 */
export function TelegramMiniApp() {
  const router = useRouter();
  const pathname = stripLocale(usePathname()); // "/am/auctions" is the same page as "/auctions"
  const [webApp, setWebApp] = useState<TelegramWebApp | null>(null);
  const depth = useRef(0); // pages opened inside this Mini App session, so "back" never leaves it
  const popped = useRef(false);
  const first = useRef(true);

  // 1. Detect Telegram and start it.
  useEffect(() => {
    const launched = isTelegramLaunch(window.location.hash, window.location.search);
    if (!launched && !readSession()) return;
    writeSession();
    let cancelled = false;
    void loadTelegram().then((tg) => {
      if (cancelled || !tg) return;
      // Telegram's script has read its launch parameters by now; keep them out of the address and history.
      if (launched) {
        const { pathname: p, search } = window.location;
        window.history.replaceState(window.history.state, '', `${p}${search}${stripTelegramHash(window.location.hash)}`);
      }
      tg.ready();
      tg.expand();
      // Scrolling a long page must not swipe the Mini App closed (Telegram 7.7+).
      if (tg.isVersionAtLeast?.('7.7')) tg.disableVerticalSwipes?.();
      if (tg.isVersionAtLeast?.('6.1')) { tg.setHeaderColor?.(BRAND_NAVY); tg.setBackgroundColor?.('#ffffff'); }
      document.documentElement.dataset.telegram = 'true';
      setWebApp(tg);
      window.dispatchEvent(new Event(TELEGRAM_READY_EVENT));
      // Opened from a shared auction link (t.me/MellaBidsBot?startapp=auction_<id>): go straight to it.
      // Only on the launch itself, so a reload does not jump back there.
      const target = launched ? startParamPath(tg.initDataUnsafe?.start_param) : null;
      if (target && window.location.pathname !== target) router.replace(target);
    });
    return () => { cancelled = true; };
    // Runs once per page load; the router object is stable.
  }, []);

  // 2. Count pages so the back button knows whether there is somewhere to go back to.
  useEffect(() => {
    const onPop = () => { popped.current = true; };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    depth.current = popped.current ? Math.max(0, depth.current - 1) : depth.current + 1;
    popped.current = false;
  }, [pathname]);

  // 3. Telegram's back button: hidden on home pages, otherwise goes back (or up to the area's home).
  useEffect(() => {
    if (!webApp) return;
    if (isRootPath(pathname)) { webApp.BackButton.hide(); return; }
    const onBack = () => { if (depth.current > 0) router.back(); else router.push(parentRoot(pathname)); };
    webApp.BackButton.onClick(onBack);
    webApp.BackButton.show();
    return () => webApp.BackButton.offClick(onBack);
  }, [webApp, pathname, router]);

  // 4. Links: other websites open in the phone's browser; "new tab" links to Mella stay in the Mini App.
  useEffect(() => {
    if (!webApp) return;
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0) return;
      const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!a) return;
      const action = classifyLink(a.getAttribute('href')!, a.getAttribute('target'), window.location.origin);
      if (action.kind === 'external') { e.preventDefault(); webApp.openLink(action.url); }
      else if (action.kind === 'internal') { e.preventDefault(); router.push(action.path); }
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [webApp, router]);

  return null;
}
