'use client';

import { useTranslations } from 'next-intl';

/**
 * Form errors are either translation keys from the client-side rules ("validation.emailInvalid")
 * or ready-made text from the API. Keys are translated; anything else is shown as it is.
 */
export function useErrorText() {
  const t = useTranslations('validation');
  return (error: string | undefined) => {
    if (!error || !error.startsWith('validation.')) return error;
    const key = error.slice('validation.'.length);
    return t.has(key as never) ? t(key as never) : error;
  };
}
