import { useTranslations } from 'next-intl';

// The three that matter most when deciding to bid; the rest is shown as people use the site.
const REASONS = ['transparent', 'fair', 'secure'] as const;

export function WhyMella() {
  const t = useTranslations('home.why');
  return (
    <section id="about" aria-labelledby="about-title" className="bg-paper text-night">
      <div className="mx-auto grid max-w-7xl gap-8 px-5 py-14 sm:gap-12 sm:px-8 lg:grid-cols-[1fr_1.3fr] lg:py-24">
        <div className="lg:sticky lg:top-28 lg:self-start">
          <p className="text-[0.78rem] font-bold uppercase tracking-[0.22em] text-night/55">{t('eyebrow')}</p>
          <h2 id="about-title" className="mt-2 font-display text-[clamp(2.2rem,5vw,3.8rem)] font-black uppercase leading-[0.95] display-wide">{t('title')}</h2>
          <p className="mt-6 max-w-md text-lg text-night/70">{t('lead')}</p>
        </div>
        <dl className="border-t-2 border-night">
          {REASONS.map((r, i) => (
            <div key={r} className="reveal grid gap-2 border-b border-night/15 py-7 sm:grid-cols-[3rem_14rem_1fr] sm:gap-6">
              <span aria-hidden className="font-display text-sm font-black tabular text-blue-600">{String(i + 1).padStart(2, '0')}</span>
              <dt className="font-display text-xl font-extrabold leading-tight">{t(`reasons.${r}.title`)}</dt>
              <dd className="text-night/75">{t(`reasons.${r}.body`)}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
