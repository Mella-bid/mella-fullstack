import type { routing } from './i18n/routing';
import type messages from './messages/en.json';

/** Makes translation keys and locales type-checked: a typo in t('…') fails `npm run typecheck`. */
declare module 'next-intl' {
  interface AppConfig {
    Locale: (typeof routing.locales)[number];
    Messages: typeof messages;
  }
}
