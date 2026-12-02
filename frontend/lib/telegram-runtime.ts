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
