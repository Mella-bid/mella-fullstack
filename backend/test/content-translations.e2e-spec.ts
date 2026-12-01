import { auctionPayload, createStaff, createTestApp, resetDb, TestApp } from './helpers';

/** Staff-written content in other languages: stored per language, served in the language asked for. */
describe('Content translations (e2e)', () => {
  let t: TestApp;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => { await resetDb(t.prisma); });

  it('serves translated titles, summaries and category names, falling back to the original', async () => {
    const admin = await createStaff(t, { role: 'ADMIN' });
    const cat = await admin.agent.post('/api/v1/admin/categories')
      .send({ name: 'Phones', translations: { am: { name: 'ስልኮች' }, ti: { name: '   ' } } }).expect(201);
    const a = await admin.agent.post('/api/v1/admin/auctions')
      .send(auctionPayload({ categoryId: cat.body.id, translations: { am: { title: 'አዲስ ስልክ', summary: 'በጣም ጥሩ ሁኔታ ላይ ያለ ስልክ።' } } })).expect(201);
    await admin.agent.post(`/api/v1/admin/auctions/${a.body.id}/publish`).expect((r) => { if (![200, 400].includes(r.status)) throw new Error(String(r.status)); });
    // Draft or published, the admin view keeps every language as stored; blank values are dropped.
    const stored = await admin.agent.get(`/api/v1/admin/auctions/${a.body.id}`).expect(200);
    expect(stored.body.translations).toEqual({ am: { title: 'አዲስ ስልክ', summary: 'በጣም ጥሩ ሁኔታ ላይ ያለ ስልክ።' } });

    // Editing only the translations (no dates sent) must not touch the schedule.
    await admin.agent.patch(`/api/v1/admin/auctions/${a.body.id}`).send({ translations: { am: { title: 'አዲሱ ስልክ' }, om: { title: 'Bilbila haaraa' } } }).expect(200);
    const after = await t.prisma.auction.findUniqueOrThrow({ where: { id: a.body.id } });
    expect(after.startsAt.toISOString()).toBe(stored.body.startsAt);
    expect(after.translations).toEqual({ am: { title: 'አዲሱ ስልክ' }, om: { title: 'Bilbila haaraa' } });

    const cats = (lang?: string) => t.agent().get('/api/v1/auctions/categories').set(lang ? { 'X-Mella-Lang': lang } : {}).expect(200);
    expect((await cats('am')).body[0].name).toBe('ስልኮች');
    expect((await cats('ti')).body[0].name).toBe('Phones');
    expect((await cats()).body[0].name).toBe('Phones');
    expect((await cats('xx')).body[0].name).toBe('Phones');
  });

  it('rejects translations that are too long or not text', async () => {
    const admin = await createStaff(t, { role: 'ADMIN' });
    const res = await admin.agent.post('/api/v1/admin/auctions').send(auctionPayload({ translations: { am: { title: 'x'.repeat(121) } } })).expect(400);
    expect(res.body.fieldErrors.translations).toBeDefined();
    await admin.agent.post('/api/v1/admin/categories').send({ name: 'Art', translations: { am: { name: 42 } } }).expect(201)
      .then((r) => expect(r.body.translations).toEqual({}));
  });
});
