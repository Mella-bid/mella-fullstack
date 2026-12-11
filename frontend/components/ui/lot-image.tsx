'use client';

import { ImageOff } from 'lucide-react';
import { useState, type ImgHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

interface Props extends Omit<ImgHTMLAttributes<HTMLImageElement>, 'src'> {
  src?: string | null;
  /** Classes for the placeholder shown when there is no photo or it fails to load. */
  fallbackClassName?: string;
  iconClassName?: string;
}

/**
 * An auction photo that never shows the browser's broken-image icon: a missing or failed photo becomes a
 * calm placeholder of the same size. Plain <img> because photos come from cookie-authenticated API routes.
 */
export function LotImage({ src, alt = '', className, fallbackClassName, iconClassName, onError, ...rest }: Props) {
  const [failed, setFailed] = useState<string | null>(null);
  if (!src || failed === src) {
    return (
      <span role={alt ? 'img' : undefined} aria-label={alt || undefined} aria-hidden={alt ? undefined : true}
        className={cn('grid size-full place-items-center bg-[linear-gradient(135deg,var(--color-paper-deep),var(--color-paper))] text-ink-muted/70', fallbackClassName)}>
        <ImageOff className={cn('size-7', iconClassName)} aria-hidden />
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={alt} className={className} onError={(e) => { setFailed(src); onError?.(e); }} {...rest} />
  );
}
