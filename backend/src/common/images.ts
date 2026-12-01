import type { Response } from 'express';
import { sniffImage } from '../profile/avatar';
import { invalid } from './errors';
import type { Delivery, ImageStore } from './storage/image-storage';

export interface UploadedImage { buffer: Buffer; size: number }

/**
 * Validates an uploaded photo (size, magic bytes) and stores it under a server-generated name.
 * The client's filename and Content-Type are never trusted or used.
 */
export async function storeImage(store: ImageStore, folder: string, file: UploadedImage | undefined, maxBytes: number) {
  if (!file?.buffer?.length) throw invalid('Choose an image to upload.', 'VALIDATION_FAILED');
  if (file.buffer.length > maxBytes) throw invalid(`Each photo must be under ${Math.round(maxBytes / 1024 / 1024)} MB.`, 'FILE_TOO_LARGE');
  const kind = sniffImage(file.buffer);
  if (!kind) throw invalid('Use JPEG, PNG or WebP photos.', 'INVALID_IMAGE');
  const key = await store.put(folder, file.buffer, kind.ext);
  return { file: key, mime: kind.mime, storage: store.kind };
}

/** Sends a stored photo: streamed from disk, or a redirect to its signed CDN address. */
export function sendDelivery(res: Response, delivery: Delivery, mime: string, cache: string) {
  res.setHeader('Cache-Control', cache);
  if (delivery.kind === 'redirect') return res.redirect(302, delivery.url);
  res.setHeader('Content-Type', mime);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.sendFile(delivery.path);
}
