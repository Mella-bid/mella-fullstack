import { promises as fs } from 'fs';
import { randomUUID } from 'crypto';
import * as path from 'path';
import { v2 as cloudinary, type UploadApiResponse } from 'cloudinary';

/** Which store holds a photo. Saved on each AuctionImage row, so photos keep working after a switch. */
export type StorageKind = 'local' | 'cloudinary';

/** How the API hands a stored photo to the browser. */
export type Delivery =
  | { kind: 'file'; path: string } // streamed from the local disk
  | { kind: 'redirect'; url: string }; // a signed CDN address that only the API hands out

/**
 * Where auction photos live. Every upload is validated by the API first (magic bytes, size); the store
 * only keeps bytes under a server-generated name. Access rules (drafts are staff-only) stay in the API:
 * a store never makes a photo publicly listable, and the API decides who gets a delivery address.
 */
export interface ImageStore {
  readonly kind: StorageKind;
  put(folder: string, buffer: Buffer, ext: string): Promise<string>;
  remove(key: string): Promise<void>;
  deliver(key: string): Delivery;
}

/** Path segments with anything that could climb out of the folder ("..", ".", empty) removed. */
const safeSegments = (key: string) => key.split(/[\\/]/).map((s) => path.basename(s)).filter((s) => s && s !== '.' && s !== '..');

/** Local disk under UPLOAD_DIR: development and Docker (the compose file keeps a volume for it). */
export class LocalImageStore implements ImageStore {
  readonly kind = 'local' as const;
  constructor(private readonly root: string) {}

  /** Keys are "<folder>/<uuid>.<ext>"; the folder is a server-side id, never user input. */
  async put(folder: string, buffer: Buffer, ext: string) {
    const dir = path.resolve(this.root, ...safeSegments(folder));
    await fs.mkdir(dir, { recursive: true });
    const name = `${randomUUID()}.${ext}`;
    await fs.writeFile(path.join(dir, name), buffer, { mode: 0o640 });
    return `${folder}/${name}`;
  }

  async remove(key: string) {
    await fs.rm(this.resolve(key), { force: true });
  }

  deliver(key: string): Delivery {
    return { kind: 'file', path: this.resolve(key) };
  }

  /** Keys are server-generated, but never trust them to stay inside the upload folder. */
  private resolve(key: string) {
    return path.resolve(this.root, ...safeSegments(key));
  }
}

/**
 * Cloudinary, for hosts without a persistent disk (Render free). Photos are uploaded as `authenticated`
 * assets: they cannot be fetched by their plain address, only through a URL signed with the API secret,
 * which the API produces after its own access check. Delivery is resized (max 1600 px) and served in the
 * best format for each browser (WebP/AVIF).
 */
export class CloudinaryImageStore implements ImageStore {
  readonly kind = 'cloudinary' as const;
  private readonly prefix: string;

  constructor(url: string, prefix = 'mella') {
    const u = new URL(url);
    cloudinary.config({
      cloud_name: u.hostname,
      api_key: decodeURIComponent(u.username),
      api_secret: decodeURIComponent(u.password),
      secure: true,
    });
    this.prefix = prefix;
  }

  async put(folder: string, buffer: Buffer, _ext: string) {
    const result = await new Promise<UploadApiResponse>((resolve, reject) => {
      const upload = cloudinary.uploader.upload_stream(
        { type: 'authenticated', resource_type: 'image', folder: `${this.prefix}/${folder}`, public_id: randomUUID(), overwrite: false },
        (err, res) => (err || !res ? reject(err ?? new Error('Cloudinary upload failed')) : resolve(res)),
      );
      upload.end(buffer);
    });
    return result.public_id;
  }

  async remove(key: string) {
    await cloudinary.uploader.destroy(key, { type: 'authenticated', resource_type: 'image', invalidate: true });
  }

  deliver(key: string): Delivery {
    return { kind: 'redirect', url: CloudinaryImageStore.signedUrl(key) };
  }

  /** Pure (no network): exposed for tests. Uses the credentials passed to the constructor. */
  static signedUrl(key: string, format = 'auto') {
    return cloudinary.url(key, {
      type: 'authenticated',
      resource_type: 'image',
      sign_url: true,
      secure: true,
      transformation: [{ width: 1600, crop: 'limit', fetch_format: format, quality: 'auto' }],
    });
  }
}

/**
 * The stores the API can read from, and the one new uploads go to. The local store is always readable
 * so photos uploaded before switching to Cloudinary keep working wherever their files still exist.
 */
export class ImageStorage {
  readonly active: ImageStore;
  private readonly stores: Partial<Record<StorageKind, ImageStore>>;

  constructor(uploadDir: string, cloudinaryUrl?: string) {
    const local = new LocalImageStore(uploadDir);
    const cloud = cloudinaryUrl ? new CloudinaryImageStore(cloudinaryUrl) : undefined;
    this.stores = { local, ...(cloud ? { cloudinary: cloud } : {}) };
    this.active = cloud ?? local;
  }

  /** Undefined when a photo lives in a store this server is not configured for. */
  get(kind: string): ImageStore | undefined {
    return this.stores[kind as StorageKind];
  }
}

export const IMAGE_STORAGE = 'MELLA_IMAGE_STORAGE';
