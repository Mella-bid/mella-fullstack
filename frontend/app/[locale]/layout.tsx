import type { Metadata } from 'next';
import { hasLocale, NextIntlClientProvider } from 'next-intl';
import { getMessages, getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { AnnouncementBanner } from '@/components/announcements/announcement-banner';
import { HtmlLang } from '@/components/i18n/html-lang';
import { clientMessages } from '@/i18n/client-messages';
import { routing } from '@/i18n/routing';

type Props = { children: ReactNode; params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations('meta');
  return { title: { default: t('siteTitle'), template: '%s | Mella' }, description: t('siteDescription') };
}

/** Public pages: the language is part of the URL, so a switch is a fast client-side navigation. */
export default async function LocaleLayout({ children, params }: Props) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const messages = await getMessages();
  return (
    <NextIntlClientProvider locale={locale} messages={clientMessages(messages)}>
      <HtmlLang locale={locale} />
      <AnnouncementBanner />
      {children}
    </NextIntlClientProvider>
  );
}
