'use client';

import { Button } from '@/components/ui/button';

export default function GlobalError({ reset }: { error: Error; reset: () => void }) {
  return (
    <main id="main" className="grid min-h-dvh place-items-center px-5 text-center">
      <div>
        <h1 className="display-wide text-3xl font-extrabold">Something went wrong</h1>
        <p className="mt-2 max-w-sm text-ink-soft">That didn’t work as expected. Try again, and if it keeps happening, contact support.</p>
        <Button className="mt-6" onClick={reset}>Try again</Button>
      </div>
    </main>
  );
}
