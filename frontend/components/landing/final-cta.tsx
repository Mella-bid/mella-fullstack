import Link from 'next/link';
import { buttonStyles } from '@/components/ui/button';

export function FinalCta() {
  return (
    <section aria-labelledby="cta-title" className="px-5 pb-20 sm:px-8 lg:pb-28">
      <div className="relative mx-auto max-w-7xl overflow-hidden rounded-[1.75rem] bg-blue-600 px-6 py-16 text-center sm:px-12 sm:py-20">
        <span aria-hidden className="font-ethiopic pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 select-none whitespace-nowrap text-[16rem] font-black leading-none text-blue-500/60 sm:text-[22rem]">መላ</span>
        <div className="relative">
          <h2 id="cta-title" className="display-wide mx-auto max-w-3xl text-[2rem] font-extrabold leading-[1.08] text-white sm:text-5xl">Be ready before the first auction opens</h2>
          <p className="mx-auto mt-5 max-w-xl text-lg text-blue-100">Create your account, add your details and you&rsquo;re set. It&rsquo;s free, and takes about a minute.</p>
          <div className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Link href="/register" className={buttonStyles('accent', 'lg')}>Create free account</Link>
            <Link href="/login" className={buttonStyles('secondary', 'lg', 'border-transparent')}>I already have an account</Link>
          </div>
        </div>
      </div>
    </section>
  );
}
