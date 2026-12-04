import { getFormatter, getLocale, getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { SUPPORT_EMAIL } from '@/lib/utils';

/** Tags available inside legal-page messages. */
export const legalTags = {
  b: (c: ReactNode) => <strong>{c}</strong>,
  email: () => <a className="font-semibold text-blue-700 underline" href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>,
};

export async function LegalPage({ title, updated, children }: { title: string; updated: Date; children: ReactNode }) {
  const [t, format, locale] = await Promise.all([getTranslations('legal'), getFormatter(), getLocale()]);
  return (
    <article className="mx-auto max-w-3xl px-5 py-16 sm:px-8 lg:py-24">
      <h1 className="display-wide text-4xl font-extrabold leading-tight sm:text-5xl">{title}</h1>
      <p className="mt-3 text-sm text-ink-muted">{t('lastUpdated', { date: format.dateTime(updated, { dateStyle: 'long' }) })}</p>
      <div className="mt-6 rounded-xl border border-marigold-500/40 bg-marigold-300/25 p-4 text-sm text-[#6b4700]">
        {t.rich('draft', { b: (c) => <strong className="font-bold">{c}</strong> })}
        {locale !== 'en' && <p className="mt-2">{t('translationNote')}</p>}
      </div>
      <div className="prose-legal mt-4">{children}</div>
    </article>
  );
}
