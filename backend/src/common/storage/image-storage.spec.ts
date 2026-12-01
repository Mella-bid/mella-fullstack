import { promises as fs } from 'fs';
import * as os from 'os';
import * as path from 'path';
import { sendDelivery } from '../images';
import { CloudinaryImageStore, ImageStorage, LocalImageStore } from './image-storage';

const FAKE_CLOUDINARY = 'cloudinary://123456789012345:fake-secret-for-tests@demo-cloud';

describe('image storage', () => {
  let dir: string;
  beforeEach(async () => { dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mella-img-')); });
  afterEach(async () => { await fs.rm(dir, { recursive: true, force: true }); });

  it('keeps photos on the local disk under a server-generated name, and removes them', async () => {
    const store = new LocalImageStore(dir);
    const key = await store.put('auctions/abc', Buffer.from('photo'), 'jpg');
    expect(key).toMatch(/^auctions\/abc\/[0-9a-f-]{36}\.jpg$/);
    const delivery = store.deliver(key);
    expect(delivery.kind).toBe('file');
    if (delivery.kind !== 'file') throw new Error('expected a file');
    expect(await fs.readFile(delivery.path, 'utf8')).toBe('photo');
    await store.remove(key);
    await expect(fs.access(delivery.path)).rejects.toThrow();
  });

  it('never resolves a key outside the upload folder', () => {
    const store = new LocalImageStore(dir);
    const d = store.deliver('../../etc/passwd');
    if (d.kind !== 'file') throw new Error('expected a file');
    expect(d.path.startsWith(path.resolve(dir))).toBe(true);
  });

  it('uses the local disk unless Cloudinary is configured, and can always read local photos', () => {
    const local = new ImageStorage(dir);
    expect(local.active.kind).toBe('local');
    expect(local.get('cloudinary')).toBeUndefined();

    const cloud = new ImageStorage(dir, FAKE_CLOUDINARY);
    expect(cloud.active.kind).toBe('cloudinary');
    expect(cloud.get('local')?.kind).toBe('local');
    expect(cloud.get('nonsense')).toBeUndefined();
  });

  it('hands out signed, resized Cloudinary addresses for private (authenticated) photos', () => {
    new CloudinaryImageStore(FAKE_CLOUDINARY);
    const url = CloudinaryImageStore.signedUrl('mella/auctions/abc/photo-id');
    expect(url).toMatch(/^https:\/\/res\.cloudinary\.com\/demo-cloud\/image\/authenticated\/s--[A-Za-z0-9_-]{8}--\//);
    expect(url).toContain('c_limit,f_auto,q_auto,w_1600');
    expect(url).toContain('mella/auctions/abc/photo-id');
    expect(url).not.toContain('fake-secret-for-tests');
    // The signature depends on the secret: a different secret gives a different address.
    new CloudinaryImageStore('cloudinary://123456789012345:another-secret@demo-cloud');
    expect(CloudinaryImageStore.signedUrl('mella/auctions/abc/photo-id')).not.toBe(url);
  });

  it('streams local photos and redirects to CDN photos, with the cache rule the route asked for', () => {
    const calls: Record<string, unknown> = {};
    const res = {
      setHeader: (k: string, v: string) => { calls[k] = v; },
      redirect: (code: number, url: string) => { calls.redirect = [code, url]; },
      sendFile: (p: string) => { calls.sendFile = p; },
    } as never;
    sendDelivery(res, { kind: 'redirect', url: 'https://res.cloudinary.com/x' }, 'image/jpeg', 'private, max-age=300');
    expect(calls).toEqual({ 'Cache-Control': 'private, max-age=300', redirect: [302, 'https://res.cloudinary.com/x'] });

    for (const k of Object.keys(calls)) delete calls[k];
    sendDelivery(res, { kind: 'file', path: '/data/a.jpg' }, 'image/jpeg', 'public, max-age=3600');
    expect(calls).toEqual({ 'Cache-Control': 'public, max-age=3600', 'Content-Type': 'image/jpeg', 'X-Content-Type-Options': 'nosniff', sendFile: '/data/a.jpg' });
  });
});
