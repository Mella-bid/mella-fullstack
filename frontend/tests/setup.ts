import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

// jsdom does not implement <dialog> methods.
if (typeof HTMLDialogElement !== 'undefined') {
  HTMLDialogElement.prototype.showModal ||= function (this: HTMLDialogElement) { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close ||= function (this: HTMLDialogElement) { this.removeAttribute('open'); };
}

// Components read their text through next-intl. Tests render them on their own (no provider),
// so the hooks are backed directly by the English catalogue: assertions see the real English text.
vi.mock('next-intl', async (importOriginal) => {
  const actual = await importOriginal<typeof import('next-intl')>();
  const { createTranslator, createFormatter } = await import('use-intl/core');
  const messages = (await import('../messages/en.json')).default;
  const timeZone = 'Africa/Addis_Ababa';
  return {
    ...actual,
    useLocale: () => 'en',
    useTranslations: (namespace?: string) => createTranslator({ locale: 'en', messages, namespace: namespace as never, timeZone }),
    useFormatter: () => createFormatter({ locale: 'en', timeZone }),
  };
});

// Locale-aware navigation falls back to plain Next.js navigation (English has no prefix).
vi.mock('@/i18n/navigation', async () => {
  const nav = await import('next/navigation');
  const Link = (await import('next/link')).default;
  return {
    Link,
    // Resolved on use, so tests that mock next/navigation partly still load.
    useRouter: () => nav.useRouter(),
    usePathname: () => nav.usePathname(),
    redirect: (...args: Parameters<typeof nav.redirect>) => nav.redirect(...args),
    getPathname: ({ href }: { href: string }) => href,
  };
});
