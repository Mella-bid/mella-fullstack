import { auctionPayload, createStaff, createTestApp, resetDb, TestApp } from './helpers';

/** Auction categories: managed with categories.manage, readable by everyone. */
describe('Auction categories (e2e)', () => {
  let t: TestApp;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => { await resetDb(t.prisma); });

  it('creates, renames and deletes categories, with clear errors for duplicates and categories in use', async () => {
    const admin = await createStaff(t, { role: 'ADMIN' });
    const vehicles = await admin.agent.post('/api/v1/admin/categories').send({ name: 'Vehicles', description: 'Cars and motorbikes' }).expect(201);
    const phones = await admin.agent.post('/api/v1/admin/categories').send({ name: 'Phones' }).expect(201);
    expect((await admin.agent.post('/api/v1/admin/categories').send({ name: 'Vehicles' }).expect(409)).body.code).toBe('DUPLICATE');

    // Renaming onto an existing name is a clear 409, not a server error.
    expect((await admin.agent.patch(`/api/v1/admin/categories/${phones.body.id}`).send({ name: 'Vehicles' }).expect(409)).body.code).toBe('DUPLICATE');
    await admin.agent.patch(`/api/v1/admin/categories/${phones.body.id}`).send({ name: 'Mobile phones' }).expect(200);

    await admin.agent.post('/api/v1/admin/auctions').send(auctionPayload({ categoryId: vehicles.body.id })).expect(201);
    expect((await admin.agent.delete(`/api/v1/admin/categories/${vehicles.body.id}`).expect(400)).body.code).toBe('CATEGORY_IN_USE');
    await admin.agent.delete(`/api/v1/admin/categories/${phones.body.id}`).expect(200);
    expect((await t.prisma.auditLog.findMany({ where: { entityType: 'AuctionCategory' }, orderBy: { createdAt: 'asc' } })).map((l) => l.action))
      .toEqual(['category.created', 'category.created', 'category.updated', 'category.deleted']);
  });

  it('lets anyone read the list, but only category managers change it', async () => {
    const admin = await createStaff(t, { role: 'ADMIN' });
    await admin.agent.post('/api/v1/admin/categories').send({ name: 'Furniture' }).expect(201);
    const writer = await createStaff(t, { permissions: ['auctions.create'] });
    const list = await t.agent().get('/api/v1/auctions/categories').expect(200);
    expect(list.body.map((c: any) => c.name)).toEqual(['Furniture']);
    await writer.agent.post('/api/v1/admin/categories').send({ name: 'Art' }).expect(403);
  });
});
