import { hasLocale, type AbstractIntlMessages } from 'next-intl';
import { getRequestConfig } from 'next-intl/server';
import { cookies, headers } from 'next/headers';
import en from '../messages/en.json';
import { ADMIN_LOCALE, AREA_HEADER, LOCALE_COOKIE, routing } from './routing';

/** Deep-merges a translation over English, so a key that is not translated yet shows in English, never as a raw key. */
function withFallback(base: AbstractIntlMessages, over: AbstractIntlMessages): AbstractIntlMessages {
  const out: AbstractIntlMessages = { ...base };
  for (const [k, v] of Object.entries(over)) {
    const b = base[k];
    out[k] = v && typeof v === 'object' && b && typeof b === 'object' ? withFallback(b, v) : v;
  }
  return out;
}

let amharic: Promise<AbstractIntlMessages> | undefined;
/** Built once and reused: it is the same for every request. */
const loadAmharic = () => (amharic ??= import('../messages/am.json').then((m) => withFallback(en, m.default)));

// A missing key in production falls back silently (English is merged in); in development it is reported.
const onError = (e: Error) => { if (process.env.NODE_ENV !== 'production') console.warn(e.message); };

export default getRequestConfig(async ({ requestLocale }) => {
  // Public pages carry the locale in the URL. The customer dashboard has no prefix, so it uses the
  // visitor's saved choice. The admin workspace is always English.
  const requested = await requestLocale;
  if ((await headers()).get(AREA_HEADER) === 'admin') return { locale: ADMIN_LOCALE, messages: en, timeZone: 'Africa/Addis_Ababa', onError };
  const saved = hasLocale(routing.locales, requested) ? undefined : (await cookies()).get(LOCALE_COOKIE)?.value;
  const locale = hasLocale(routing.locales, requested) ? requested : hasLocale(routing.locales, saved) ? saved : routing.defaultLocale;
  const messages = locale === 'en' ? en : await loadAmharic();
  return {
    locale,
    messages,
    timeZone: 'Africa/Addis_Ababa',
    onError,
  };
});
