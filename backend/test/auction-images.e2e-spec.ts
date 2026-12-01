import { promises as fs } from 'fs';
import * as path from 'path';
import { loadConfiguration } from '../src/config/configuration';
import { auctionPayload, createStaff, createTestApp, PNG, resetDb, TestApp } from './helpers';

/** Auction photos through the storage layer (the local disk in tests; Cloudinary when CLOUDINARY_URL is set). */
describe('Auction photos (e2e)', () => {
  let t: TestApp;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => { await resetDb(t.prisma); });

  it('keeps draft photos staff-only, publishes them with the auction, and deletes the file with the photo', async () => {
    const manager = await createStaff(t, { departments: [{ key: 'AUCTIONS' }] });
    const created = await manager.agent.post('/api/v1/admin/auctions').send(auctionPayload()).expect(201);
    const id = created.body.id as string;
    const photo = Buffer.concat([PNG, Buffer.from('first')]);
    const [first] = (await manager.agent.post(`/api/v1/admin/auctions/${id}/images`).attach('images', photo, 'a.png').expect(201)).body;
    await manager.agent.post(`/api/v1/admin/auctions/${id}/images`).attach('images', PNG, 'b.png').expect(201);

    // Stored by the active store under a server-generated key in the auction's folder.
    const row = await t.prisma.auctionImage.findUniqueOrThrow({ where: { id: first.id } });
    expect(row.storage).toBe('local');
    expect(row.file).toMatch(new RegExp(`^auctions/${id}/[0-9a-f-]{36}\\.png$`));

    // Draft: staff can see it, the public cannot.
    const staffView = await manager.agent.get(`/api/v1/admin/auctions/${id}/images/${first.id}`).expect(200);
    expect(Buffer.from(staffView.body).equals(photo)).toBe(true);
    expect(staffView.headers['cache-control']).toBe('private, max-age=300');
    await t.agent().get(`/api/v1/auctions/${id}/images/${first.id}`).expect(404);

    // Published: public, cacheable.
    await manager.agent.post(`/api/v1/admin/auctions/${id}/publish`).expect(200);
    const publicView = await t.agent().get(`/api/v1/auctions/${id}/images/${first.id}`).expect(200);
    expect(publicView.headers['content-type']).toBe('image/png');
    expect(publicView.headers['cache-control']).toBe('public, max-age=3600');

    // Removing a photo deletes its file too.
    const file = path.resolve(loadConfiguration().uploadDir, row.file);
    await fs.access(file);
    await manager.agent.delete(`/api/v1/admin/auctions/${id}/images/${first.id}`).expect(200);
    await expect(fs.access(file)).rejects.toThrow();
    await t.agent().get(`/api/v1/auctions/${id}/images/${first.id}`).expect(404);
  });

  it('answers 404 for a photo kept in a store this server is not configured for', async () => {
    const manager = await createStaff(t, { departments: [{ key: 'AUCTIONS' }] });
    const id = (await manager.agent.post('/api/v1/admin/auctions').send(auctionPayload()).expect(201)).body.id as string;
    const [img] = (await manager.agent.post(`/api/v1/admin/auctions/${id}/images`).attach('images', PNG, 'a.png').expect(201)).body;
    await t.prisma.auctionImage.update({ where: { id: img.id }, data: { storage: 'cloudinary' } });
    await manager.agent.get(`/api/v1/admin/auctions/${id}/images/${img.id}`).expect(404);
  });
});
