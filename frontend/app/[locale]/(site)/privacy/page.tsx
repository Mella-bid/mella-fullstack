import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { LegalPage, legalTags } from '@/components/landing/legal';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('meta');
  return { title: t('privacyTitle') };
}

export default async function PrivacyPage() {
  const [meta, t] = await Promise.all([getTranslations('meta'), getTranslations('legal.privacy')]);
  return (
    <LegalPage title={meta('privacyTitle')} updated={new Date('2026-11-30')}>
      <h2>{t('collect.title')}</h2>
      <ul>
        <li>{t.rich('collect.account', legalTags)}</li>
        <li>{t.rich('collect.picture', legalTags)}</li>
        <li>{t.rich('collect.security', legalTags)}</li>
        <li>{t.rich('collect.terms', legalTags)}</li>
      </ul>

      <h2>{t('use.title')}</h2>
      <ul>
        <li>{t('use.account')}</li>
        <li>{t('use.activity')}</li>
        <li>{t('use.abuse')}</li>
        <li>{t('use.auctions')}</li>
      </ul>
      <p>{t('use.noSale')}</p>

      <h2>{t('protect.title')}</h2>
      <p>{t('protect.body')}</p>

      <h2>{t('cookies.title')}</h2>
      <p>{t('cookies.body')}</p>
      <ul>
        <li>{t.rich('cookies.at', legalTags)}</li>
        <li>{t.rich('cookies.rt', legalTags)}</li>
        <li>{t.rich('cookies.auth', legalTags)}</li>
        <li>{t.rich('cookies.locale', legalTags)}</li>
      </ul>

      <h2>{t('retention.title')}</h2>
      <p>{t('retention.body')}</p>

      <h2>{t('choices.title')}</h2>
      <p>{t('choices.body')}</p>

      <h2>{t('contact.title')}</h2>
      <p>{t.rich('contact.body', legalTags)}</p>
    </LegalPage>
  );
}
