import { NextIntlClientProvider } from 'next-intl';
import { getLocale, getMessages } from 'next-intl/server';
import type { ReactNode } from 'react';
import { HtmlLang } from '@/components/i18n/html-lang';
import { ADMIN_NAMESPACES, clientMessages, DASHBOARD_NAMESPACES } from '@/i18n/client-messages';

/**
 * Translations for areas without a language in the URL. The customer dashboard follows the saved choice;
 * the admin workspace is always English (see i18n/request.ts).
 */
export async function IntlProvider({ area, children }: { area: 'dashboard' | 'admin'; children: ReactNode }) {
  const [messages, locale] = await Promise.all([getMessages(), getLocale()]);
  return (
    <NextIntlClientProvider messages={clientMessages(messages, area === 'admin' ? ADMIN_NAMESPACES : DASHBOARD_NAMESPACES)}>
      {/* The root layout is not re-rendered when moving between dashboard and admin, so keep <html lang> (used by error text) in step. */}
      <HtmlLang locale={locale} />
      {children}
    </NextIntlClientProvider>
  );
}
