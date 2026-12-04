import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { LegalPage, legalTags } from '@/components/landing/legal';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('meta');
  return { title: t('termsTitle') };
}

export default async function TermsPage() {
  const [meta, t] = await Promise.all([getTranslations('meta'), getTranslations('legal.terms')]);
  return (
    <LegalPage title={meta('termsTitle')} updated={new Date('2026-11-18')}>
      <h2>{t('who.title')}</h2>
      <p>{t('who.body')}</p>

      <h2>{t('account.title')}</h2>
      <ul>
        <li>{t('account.private')}</li>
        <li>{t('account.one')}</li>
        <li>{t('account.change')}</li>
        <li>{t('account.close')}</li>
      </ul>

      <h2>{t('auctions.title')}</h2>
      <p>{t('auctions.body')}</p>
      <ul>
        <li>{t('auctions.cancel')}</li>
        <li>{t('auctions.open')}</li>
        <li>{t('auctions.rules')}</li>
      </ul>

      <h2>{t('payments.title')}</h2>
      <p>{t('payments.body')}</p>

      <h2>{t('use.title')}</h2>
      <p>{t('use.body')}</p>

      <h2>{t('availability.title')}</h2>
      <p>{t('availability.body')}</p>

      <h2>{t('liability.title')}</h2>
      <p>{t('liability.body')}</p>

      <h2>{t('changes.title')}</h2>
      <p>{t('changes.body')}</p>

      <h2>{t('law.title')}</h2>
      <p>{t('law.body')}</p>

      <h2>{t('contact.title')}</h2>
      <p>{t.rich('contact.body', legalTags)}</p>
    </LegalPage>
  );
}
