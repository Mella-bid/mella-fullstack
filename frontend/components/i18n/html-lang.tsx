'use client';

import { useEffect } from 'react';

/**
 * The root layout is not re-rendered on a client-side language switch, so keep <html lang> in step here.
 * Screen readers, hyphenation and font fallback all depend on it.
 */
export function HtmlLang({ locale }: { locale: string }) {
  useEffect(() => { document.documentElement.lang = locale; }, [locale]);
  return null;
}
