import { Building2, Mail, MapPin, Phone } from 'lucide-react';
import { getFormatter, getLocale, getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { COMPANY } from '@/lib/company';

/** Tags available inside legal-page messages. */
export const legalTags = {
  b: (c: ReactNode) => <strong>{c}</strong>,
  company: () => <strong>{COMPANY.name}</strong>,
  email: () => <a className="font-semibold text-blue-700 underline" href={`mailto:${COMPANY.email}`}>{COMPANY.email}</a>,
};

type Section = Record<string, string>;
/** The legal namespaces are walked by key at run time, so their translator is used with plain string keys. */
type LegalT = { (key: string): string; rich: (key: string, tags: typeof legalTags) => ReactNode; raw: (key: string) => unknown };
type Block = { kind: 'p'; key: string } | { kind: 'ul'; keys: string[] };

/** A section's keys in order: `p…` keys become paragraphs, runs of `li…` keys become one list. */
function blocks(section: Section): Block[] {
  const out: Block[] = [];
  for (const key of Object.keys(section)) {
    if (key === 'title') continue;
    if (key.startsWith('li')) {
      const last = out[out.length - 1];
      if (last?.kind === 'ul') last.keys.push(key);
      else out.push({ kind: 'ul', keys: [key] });
    } else out.push({ kind: 'p', key });
  }
  return out;
}

/** The company's contact details, the same on every legal page and in the footer. */
async function ContactCard() {
  const t = await getTranslations('legal.contact');
  const rows = [
    { icon: Building2, label: t('company'), value: COMPANY.name },
    { icon: MapPin, label: t('address'), value: COMPANY.address },
    { icon: Phone, label: t('phone'), value: <a href={`tel:${COMPANY.phone}`} className="text-blue-700 hover:underline">{COMPANY.phoneDisplay}</a> },
    { icon: Mail, label: t('email'), value: <a href={`mailto:${COMPANY.email}`} className="text-blue-700 hover:underline">{COMPANY.email}</a> },
  ];
  return (
    <dl className="not-prose mt-4 grid gap-4 rounded-2xl border border-line bg-white p-5 sm:grid-cols-2">
      {rows.map(({ icon: Icon, label, value }) => (
        <div key={label} className="flex gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-blue-50 text-blue-600"><Icon className="size-4" aria-hidden /></span>
          <div className="min-w-0">
            <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">{label}</dt>
            <dd className="mt-0.5 break-words font-semibold text-indigo-ink">{value}</dd>
          </div>
        </div>
      ))}
    </dl>
  );
}

/**
 * A full legal page from messages: `<ns>.intro`, then `<ns>.sections.<id>` in order, numbered, with a short
 * table of contents. The section called `contact` ends with the company's contact details.
 */
export async function LegalPage({ title, ns, updated }: { title: string; ns: 'legal.terms' | 'legal.privacy'; updated: Date }) {
  const [tl, tn, format, locale] = await Promise.all([getTranslations('legal'), getTranslations(ns), getFormatter(), getLocale()]);
  const t = tn as unknown as LegalT;
  const sections = t.raw('sections') as Record<string, Section>;
  const ids = Object.keys(sections);
  return (
    <article className="mx-auto max-w-3xl px-5 py-14 sm:px-8 lg:py-20">
      <h1 className="display-wide text-4xl font-extrabold leading-tight sm:text-5xl">{title}</h1>
      <p className="mt-3 text-sm text-ink-muted">{tl('lastUpdated', { date: format.dateTime(updated, { dateStyle: 'long' }) })}</p>
      {locale !== 'en' && <p className="mt-4 rounded-xl border border-line bg-white p-4 text-sm text-ink-soft">{tl('translationNote')}</p>}
      <p className="mt-6 text-lg leading-relaxed text-ink-soft">{t.rich('intro', legalTags)}</p>

      <nav aria-labelledby="legal-contents" className="mt-8 rounded-2xl border border-line bg-white p-5">
        <h2 id="legal-contents" className="text-xs font-bold uppercase tracking-[0.14em] text-ink-muted">{tl('contents')}</h2>
        <ol className="mt-3 gap-x-6 text-sm sm:columns-2">
          {ids.map((id, i) => (
            <li key={id} className="flex break-inside-avoid gap-2 py-0.5"><span className="w-5 shrink-0 text-right tabular text-ink-muted">{i + 1}.</span><a href={`#${id}`} className="font-medium text-blue-700 hover:underline">{t(`sections.${id}.title` )}</a></li>
          ))}
        </ol>
      </nav>

      <div className="prose-legal mt-4">
        {ids.map((id, i) => (
          <section key={id} id={id} aria-labelledby={`${id}-title`}>
            <h2 id={`${id}-title`}>{i + 1}. {t(`sections.${id}.title` )}</h2>
            {blocks(sections[id]).map((b) => b.kind === 'p'
              ? <p key={b.key}>{t.rich(`sections.${id}.${b.key}`, legalTags)}</p>
              : <ul key={b.keys[0]}>{b.keys.map((k) => <li key={k}>{t.rich(`sections.${id}.${k}`, legalTags)}</li>)}</ul>)}
            {id === 'contact' && <ContactCard />}
          </section>
        ))}
      </div>
    </article>
  );
}
