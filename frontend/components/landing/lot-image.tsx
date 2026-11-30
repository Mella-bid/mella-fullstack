import { Gavel } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * A lot photo in a fixed-ratio frame (no layout shift). Photos come from Mella's own API, which the
 * content-security policy allows; `priority` marks the one above-the-fold image as the LCP candidate.
 */
export function LotImage({ src, alt, className, priority, sizes }: { src: string | null; alt: string; className?: string; priority?: boolean; sizes?: string }) {
  return (
    <div className={cn('relative overflow-hidden bg-night-soft', className)}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt={alt}
          sizes={sizes}
          loading={priority ? 'eager' : 'lazy'}
          decoding="async"
          fetchPriority={priority ? 'high' : 'auto'}
          className="absolute inset-0 size-full object-cover"
        />
      ) : (
        <div className="absolute inset-0 grid place-items-center text-white/25"><Gavel className="size-10" aria-hidden /></div>
      )}
    </div>
  );
}
