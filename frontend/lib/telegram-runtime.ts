/**
 * Browser-side access to Telegram's WebApp object. Everything here is a no-op outside the Mini App,
 * so components can call it unconditionally.
 */
import type { TelegramWebApp } from './telegram';

/** Fired once Telegram's script has loaded and the Mini App is set up (see TelegramMiniApp). */
export const TELEGRAM_READY_EVENT = 'mella:telegram-ready';

/** Telegram's WebApp object, but only when the site really runs as the Mini App. */
export function telegramWebApp(): TelegramWebApp | null {
  if (typeof window === 'undefined' || document.documentElement.dataset.telegram !== 'true') return null;
  return window.Telegram?.WebApp ?? null;
}

/** Runs `cb` as soon as the Mini App is ready (now, or once Telegram's script has loaded). Returns a cleanup. */
export function onTelegramReady(cb: (tg: TelegramWebApp) => void): () => void {
  const now = telegramWebApp();
  if (now) { cb(now); return () => {}; }
  const listener = () => { const tg = telegramWebApp(); if (tg) cb(tg); };
  window.addEventListener(TELEGRAM_READY_EVENT, listener, { once: true });
  return () => window.removeEventListener(TELEGRAM_READY_EVENT, listener);
}

/** A short vibration on phones that support it, inside Telegram only. */
export const haptic = {
  success: () => telegramWebApp()?.HapticFeedback?.notificationOccurred('success'),
  error: () => telegramWebApp()?.HapticFeedback?.notificationOccurred('error'),
  tap: () => telegramWebApp()?.HapticFeedback?.impactOccurred('light'),
};

/**
 * Asks once per Telegram account whether the bot may send messages: password reset codes need it.
 * Telegram shows its own prompt; saying no changes nothing else.
 */
export function askToSendMessages(): void {
  const tg = telegramWebApp();
  const user = tg?.initDataUnsafe?.user;
  if (!tg?.requestWriteAccess || !tg.isVersionAtLeast?.('6.9') || user?.allows_write_to_pm) return;
  const key = `mella:telegram-messages-asked:${user?.id ?? 'unknown'}`;
  try {
    if (localStorage.getItem(key)) return;
    localStorage.setItem(key, '1');
  } catch { /* storage unavailable: ask anyway */ }
  try { tg.requestWriteAccess(); } catch { /* another Telegram prompt is open */ }
}
