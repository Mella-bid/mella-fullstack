import type { ReactNode } from 'react';

export function LegalPage({ title, updated, children }: { title: string; updated: string; children: ReactNode }) {
  return (
    <article className="mx-auto max-w-3xl px-5 py-16 sm:px-8 lg:py-24">
      <h1 className="display-wide text-4xl font-extrabold leading-tight sm:text-5xl">{title}</h1>
      <p className="mt-3 text-sm text-ink-muted">Last updated {updated}</p>
      <div className="mt-6 rounded-xl border border-marigold-500/40 bg-marigold-300/25 p-4 text-sm text-[#6b4700]">
        <strong className="font-bold">Early-access draft.</strong> This text describes how Mella is intended to work while we prepare to launch auctions. It will be reviewed by legal counsel and finalised before the first auction opens.
      </div>
      <div className="prose-legal mt-4">{children}</div>
    </article>
  );
}
