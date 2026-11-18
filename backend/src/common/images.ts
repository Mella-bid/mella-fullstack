import { promises as fs } from 'fs';
import { randomUUID } from 'crypto';
import * as path from 'path';
import { sniffImage } from '../profile/avatar';
import { invalid } from './errors';

export interface UploadedImage { buffer: Buffer; size: number }

/**
 * Stores an image under `dir` with a server-generated name after checking its magic bytes.
 * The client's filename and Content-Type are never trusted or used.
 */
export async function storeImage(dir: string, file: UploadedImage | undefined, maxBytes: number) {
  if (!file?.buffer?.length) throw invalid('Choose an image to upload.', 'VALIDATION_FAILED');
  if (file.buffer.length > maxBytes) throw invalid(`Each photo must be under ${Math.round(maxBytes / 1024 / 1024)} MB.`, 'FILE_TOO_LARGE');
  const kind = sniffImage(file.buffer);
  if (!kind) throw invalid('Use JPEG, PNG or WebP photos.', 'INVALID_IMAGE');
  await fs.mkdir(dir, { recursive: true });
  const name = `${randomUUID()}.${kind.ext}`;
  await fs.writeFile(path.join(dir, name), file.buffer, { mode: 0o640 });
  return { file: name, mime: kind.mime };
}

export const safeJoin = (dir: string, name: string) => path.join(dir, path.basename(name));
