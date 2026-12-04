import { NextIntlClientProvider } from 'next-intl';
import { getMessages, getTranslations } from 'next-intl/server';
import { clientMessages } from '@/i18n/client-messages';
import { buttonStyles } from '@/components/ui/button';
import { Logo } from '@/components/brand/logo';
import { Link } from '@/i18n/navigation';

export default async function NotFound() {
  const t = await getTranslations('common');
  // This page renders outside every layout's provider, but the logo and link are client components.
  return (
    <NextIntlClientProvider messages={clientMessages(await getMessages(), ['common'])}>
      <main id="main" className="grid min-h-dvh place-items-center px-5 text-center">
        <div>
          <Logo className="mb-10" />
          <p className="display-wide font-display text-8xl font-extrabold text-blue-600">404</p>
          <h1 className="mt-2 text-2xl font-bold">{t('notFoundTitle')}</h1>
          <p className="mt-2 text-ink-soft">{t('notFoundBody')}</p>
          <Link href="/" className={buttonStyles('primary', 'md', 'mt-8')}>{t('backHome')}</Link>
        </div>
      </main>
    </NextIntlClientProvider>
  );
}
