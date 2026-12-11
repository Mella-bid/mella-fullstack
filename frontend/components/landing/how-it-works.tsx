import { Info } from 'lucide-react';
import { useTranslations } from 'next-intl';

const STEPS = ['choose', 'pay', 'verify', 'win'] as const;

export function HowItWorks() {
  const t = useTranslations('home.how');
  return (
    <section id="how" aria-labelledby="how-title" className="bg-cream-deep text-night">
      <div className="mx-auto max-w-7xl px-5 py-14 sm:px-8 lg:py-24">
        <div className="max-w-3xl">
          <p className="text-[0.78rem] font-bold uppercase tracking-[0.22em] text-night/55">{t('eyebrow')}</p>
          <h2 id="how-title" className="mt-2 font-display text-[clamp(2.2rem,5vw,3.8rem)] font-black uppercase leading-[0.95] display-wide">{t('title')}</h2>
        </div>

        <ol className="mt-10 grid gap-x-8 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((s, i) => (
            <li key={s} className="reveal relative">
              <div className="flex items-center gap-4">
                <span className="font-display text-5xl font-black sm:text-6xl leading-none text-outline text-night display-wide">{String(i + 1).padStart(2, '0')}</span>
                {i < STEPS.length - 1 && <span aria-hidden className="hidden h-0.5 flex-1 bg-[repeating-linear-gradient(90deg,var(--color-night)_0_8px,transparent_8px_14px)] opacity-40 lg:block" />}
              </div>
              <h3 className="mt-5 font-display text-2xl font-extrabold">{t(`steps.${s}.title`)}</h3>
              <p className="mt-2 text-night/75">{t(`steps.${s}.body`)}</p>
            </li>
          ))}
        </ol>

        <p className="mt-14 flex max-w-3xl items-start gap-3 border-l-4 border-marigold-500 bg-cream py-4 pl-4 pr-5 text-night/85">
          <Info className="mt-0.5 size-5 shrink-0" aria-hidden />
          <span>{t.rich('note', { b: (c) => <strong>{c}</strong> })}</span>
        </p>
      </div>
    </section>
  );
}
