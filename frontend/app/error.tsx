'use client';

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';

/**
 * The last-resort error screen sits above every translation provider (it must work even when they fail),
 * so its few words are kept here and picked by the page's language.
 */
const TEXT = {
  en: { title: 'Something went wrong', body: 'That didn’t work as expected. Try again, and if it keeps happening, contact support.', retry: 'Try again' },
  am: { title: 'የሆነ ችግር ተፈጥሯል', body: 'ያሰብነው አልሆነም። እንደገና ይሞክሩ፤ ችግሩ ከቀጠለ የድጋፍ ቡድናችንን ያግኙ።', retry: 'እንደገና ይሞክሩ' },
  ti: { title: 'ገለ ጸገም ኣጋጢሙ', body: 'ከም ዝተጸበናዮ ኣይሰርሐን። ደጊምኩም ፈትኑ፤ እንተቐጺሉ ንጉጅለ ደገፍ ተወከሱ።', retry: 'ደጊምኩም ፈትኑ' },
  om: { title: 'Rakkoon uumameera', body: 'Akka eegame hin hojjenne. Irra deebiin yaali; yoo itti fufe garee deeggarsaa qunnami.', retry: 'Irra deebi’ii yaali' },
} as const;

export default function GlobalError({ reset }: { error: Error; reset: () => void }) {
  const [lang, setLang] = useState<keyof typeof TEXT>('en');
  useEffect(() => { const l = document.documentElement.lang; if (l in TEXT) setLang(l as keyof typeof TEXT); }, []);
  const t = TEXT[lang];
  return (
    <main id="main" className="grid min-h-dvh place-items-center px-5 text-center">
      <div>
        <h1 className="display-wide text-3xl font-extrabold">{t.title}</h1>
        <p className="mt-2 max-w-sm text-ink-soft">{t.body}</p>
        <Button className="mt-6" onClick={reset}>{t.retry}</Button>
      </div>
    </main>
  );
}
