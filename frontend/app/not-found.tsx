import Link from 'next/link';
import { buttonStyles } from '@/components/ui/button';
import { Logo } from '@/components/brand/logo';

export default function NotFound() {
  return (
    <main id="main" className="grid min-h-dvh place-items-center px-5 text-center">
      <div>
        <Logo className="mb-10" />
        <p className="display-wide font-display text-8xl font-extrabold text-blue-600">404</p>
        <h1 className="mt-2 text-2xl font-bold">We can’t find that page</h1>
        <p className="mt-2 text-ink-soft">The link may be old, or the page may have moved.</p>
        <Link href="/" className={buttonStyles('primary', 'md', 'mt-8')}>Back to Mella</Link>
      </div>
    </main>
  );
}
