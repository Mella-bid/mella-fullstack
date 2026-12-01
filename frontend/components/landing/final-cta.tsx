import { ArrowRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';

export function FinalCta() {
  const t = useTranslations('home.cta');
  return (
    <section aria-labelledby="cta-title" className="relative isolate overflow-hidden bg-blue-600 text-white">
      <div aria-hidden className="absolute -right-24 -top-24 -z-10 size-[28rem] rounded-full border-[3rem] border-white/10" />
      <div aria-hidden className="absolute -bottom-40 right-40 -z-10 size-[22rem] rounded-full bg-marigold-400/90" />
      <div className="mx-auto max-w-7xl px-5 py-24 sm:px-8 lg:py-32">
        <h2 id="cta-title" className="reveal max-w-4xl font-display text-[clamp(2.8rem,8vw,6.5rem)] font-black uppercase leading-[0.88] display-wide">
          {t('title')}
        </h2>
        <p className="mt-6 max-w-xl text-lg text-white/80">{t('lead')}</p>
        <div className="mt-10 flex flex-wrap gap-3">
          <Link href="/register" className="group inline-flex items-center gap-2 rounded-full bg-white px-7 py-3.5 text-base font-bold text-night transition-colors hover:bg-marigold-300">
            {t('create')} <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
          </Link>
          <Link href="/auctions" className="inline-flex items-center rounded-full border border-white/40 px-7 py-3.5 text-base font-semibold hover:border-white hover:bg-white/10">{t('explore')}</Link>
        </div>
      </div>
    </section>
  );
}
