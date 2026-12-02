import { auctionPayload, createStaff, createTestApp, PNG, resetDb, TestApp } from './helpers';

/** The public marketplace list: phases, sorting, search, category filter and paging. */
describe('Public auction catalogue (e2e)', () => {
  let t: TestApp;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });

  const ids: Record<string, string> = {};
  let categoryId: string;

  beforeAll(async () => {
    await resetDb(t.prisma);
    const manager = await createStaff(t, { departments: [{ key: 'AUCTIONS' }] });
    categoryId = (await manager.agent.post('/api/v1/admin/categories').send({ name: 'Phones' }).expect(201)).body.id;
    const make = async (key: string, title: string, startingBid: number, startsInMin: number, extra: Record<string, unknown> = {}) => {
      const startsAt = new Date(Date.now() + startsInMin * 60_000);
      const a = await manager.agent.post('/api/v1/admin/auctions')
        .send(auctionPayload({ title, startingBid, minIncrement: 100, startsAt: startsAt.toISOString(), endsAt: new Date(startsAt.getTime() + 3 * 3_600_000).toISOString(), ...extra }))
        .expect(201);
      await manager.agent.post(`/api/v1/admin/auctions/${a.body.id}/images`).attach('images', PNG, 'p.png').expect(201);
      await manager.agent.post(`/api/v1/admin/auctions/${a.body.id}/publish`).expect(200);
      ids[key] = a.body.id;
    };
    await make('upcomingLate', 'Washing machine', 3000, 120);
    await make('upcomingSoon', 'Samsung phone', 9000, 60, { categoryId });
    await make('live', 'iPhone 13', 8000, 90, { categoryId });
    await make('ended', 'Old sofa', 5000, 180);

    // Move two of them along without the full bidding flow (that has its own tests).
    const minutes = (m: number) => new Date(Date.now() + m * 60_000);
    await t.prisma.auction.update({ where: { id: ids.live }, data: { status: 'LIVE', startsAt: minutes(-30), endsAt: minutes(30), currentBidAmount: 12000, bidCount: 3 } });
    await t.prisma.auction.update({ where: { id: ids.ended }, data: { status: 'COMPLETED', startsAt: minutes(-300), endsAt: minutes(-60), publishedAt: minutes(-600) } });
  });

  const list = async (query: string) => (await t.agent().get(`/api/v1/auctions?${query}`).expect(200)).body as { items: { id: string }[]; total: number };
  const order = async (query: string) => (await list(query)).items.map((a) => Object.keys(ids).find((k) => ids[k] === a.id));

  it('lists open auctions with live ones first (recommended)', async () => {
    expect(await order('phase=active&sort=recommended')).toEqual(['live', 'upcomingSoon', 'upcomingLate']);
    expect(await order('phase=all&sort=recommended')).toEqual(['live', 'upcomingSoon', 'upcomingLate', 'ended']);
  });

  it('sorts by the next deadline, price (current bid, else starting bid), bids and newest', async () => {
    expect(await order('phase=active&sort=ending_soon')).toEqual(['live', 'upcomingSoon', 'upcomingLate']);
    expect(await order('sort=price_low')).toEqual(['upcomingLate', 'ended', 'upcomingSoon', 'live']);
    expect(await order('sort=price_high')).toEqual(['live', 'upcomingSoon', 'ended', 'upcomingLate']);
    expect((await order('sort=most_bids'))[0]).toBe('live');
    expect(await order('sort=newest')).toEqual(['live', 'upcomingSoon', 'upcomingLate', 'ended']);
  });

  it('combines sorting with search, category and paging', async () => {
    expect(await order('sort=price_low&q=PHONE')).toEqual(['upcomingSoon', 'live']); // case-insensitive "phone" in the title
    expect(await order(`sort=price_high&categoryId=${categoryId}`)).toEqual(['live', 'upcomingSoon']);
    const page2 = await list('phase=all&sort=price_low&limit=3&page=2');
    expect(page2.total).toBe(4);
    expect(page2.items.map((a) => a.id)).toEqual([ids.live]);
  });

  it('keeps the original order when no sort is given, and refuses unknown sorts', async () => {
    expect(await order('phase=upcoming')).toEqual(['upcomingSoon', 'upcomingLate']);
    await t.agent().get('/api/v1/auctions?sort=cheapest').expect(400);
    await t.agent().get("/api/v1/auctions?sort=price_low';DROP TABLE \"Auction\";--").expect(400);
  });
});
