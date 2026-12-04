import { AuctionSchedulerService } from '../src/auctions/scheduler.service';
import { TelegramBotService } from '../src/auth/telegram-bot.service';
import { AppConfig, CONFIG } from '../src/config/configuration';
import { TelegramAlertsService } from '../src/notifications/telegram-alerts.service';
import { auctionPayload, createStaff, createTestApp, PNG, registerAndSignIn, resetDb, TestApp } from './helpers';

describe('Telegram alerts (e2e)', () => {
  let t: TestApp;
  let send: jest.SpyInstance;
  let origins: string[];
  beforeAll(async () => {
    t = await createTestApp();
    const config = t.app.get<AppConfig>(CONFIG);
    origins = config.corsOrigins;
    config.corsOrigins = ['https://mella.example'];
  });
  afterAll(async () => { t.app.get<AppConfig>(CONFIG).corsOrigins = origins; await t.close(); });
  beforeEach(async () => { await resetDb(t.prisma); send = jest.spyOn(t.app.get(TelegramBotService), 'send').mockResolvedValue(true); });
  afterEach(() => send.mockRestore());

  const tick = () => t.app.get(TelegramAlertsService).tick();
  const schedule = () => t.app.get(AuctionSchedulerService).tick();
  const messages = () => send.mock.calls.map(([to, text]) => `${to}: ${text}`);
  const titled = (s: string) => messages().filter((m) => m.includes(s));

  async function bidder(telegramId: string | null, auctionId: string) {
    const c = await registerAndSignIn(t);
    await t.prisma.user.update({ where: { id: c.user.id }, data: { telegramId } });
    await c.agent.post(`/api/v1/auctions/${auctionId}/register`).expect(201);
    return c;
  }
  async function auction(title: string) {
    const m = await createStaff(t, { departments: [{ key: 'AUCTIONS' }] });
    const id = (await m.agent.post('/api/v1/admin/auctions').send(auctionPayload({ title, registrationFee: 0 })).expect(201)).body.id as string;
    await m.agent.post(`/api/v1/admin/auctions/${id}/images`).attach('images', PNG, 'a.png').expect(201);
    await m.agent.post(`/api/v1/admin/auctions/${id}/publish`).expect(200);
    return { id, manager: m };
  }
  const minutes = (n: number) => new Date(Date.now() + n * 60_000);

  it('follows an auction: open, outbid, closing soon, won. Each once, with a link', async () => {
    const { id, manager } = await auction('Phone <S21> & case');
    const a = await bidder('101', id);
    const b = await bidder('102', id);
    await t.prisma.auction.update({ where: { id }, data: { startsAt: minutes(-1), endsAt: minutes(60) } });
    await schedule();
    await tick();
    expect(titled('Bidding is open')).toHaveLength(2);
    expect(titled('Bidding is open')[0]).toContain('Phone &lt;S21&gt; &amp; case');

    await a.agent.post(`/api/v1/auctions/${id}/bids`).send({ amount: 3000 }).expect(201);
    await b.agent.post(`/api/v1/auctions/${id}/bids`).send({ amount: 3500 }).expect(201);
    await tick();
    await tick();
    expect(titled('You were outbid')).toEqual([expect.stringMatching(/^101: /)]);
    const outbid = send.mock.calls.find(([, text]) => text.includes('outbid'))!;
    expect(outbid[2]).toEqual({ label: 'Open auction', openApp: `https://mella.example/dashboard/auctions/${id}` });

    await schedule();
    await tick();
    expect(titled('closes in')).toHaveLength(0); // an hour left
    await t.prisma.auction.update({ where: { id }, data: { endsAt: minutes(10) } });
    await schedule();
    await schedule();
    await tick();
    expect(titled('closes in 10 minutes')).toHaveLength(2);

    await manager.agent.post(`/api/v1/admin/auctions/${id}/close`).send({ reason: 'Time is up' }).expect(200);
    await manager.agent.post(`/api/v1/admin/auctions/${id}/finalize`).expect(200);
    await tick();
    expect(titled('You won')).toEqual([expect.stringMatching(/^102: /)]);
  });

  it('sends customers a photo card when an auction is published, unless it was cancelled meanwhile', async () => {
    const c = await registerAndSignIn(t);
    await t.prisma.user.update({ where: { id: c.user.id }, data: { telegramId: '301' } });
    await registerAndSignIn(t); // no Telegram
    const { id } = await auction('Red <bike>');
    expect(await tick()).toBe(1);
    expect(await tick()).toBe(0);
    const [to, text, button, photo] = send.mock.calls[0];
    expect(to).toBe('301');
    for (const part of ['Red &lt;bike&gt;', 'barely used two-group', '3,000 ETB', 'Free', 'Registration is open']) expect(text).toContain(part);
    expect(button).toEqual({ label: 'Register to bid', openApp: `https://mella.example/dashboard/auctions/${id}` });
    expect(photo).toMatch(new RegExp(`^https://mella.example/api/v1/auctions/${id}/images/`));
    await t.agent().get(new URL(photo).pathname).expect(200); // Telegram fetches it without signing in

    await t.prisma.user.update({ where: { id: c.user.id }, data: { preferredLanguage: 'am' } });
    await auction('Blue bike');
    expect(await tick()).toBe(1);
    expect(send.mock.calls[1][1]).toContain('የመነሻ ዋጋ');
    expect(send.mock.calls[1][2].label).toBe('ለመጫረት ይመዝገቡ');

    const second = await auction('Cancelled at once');
    await t.prisma.auction.update({ where: { id: second.id }, data: { status: 'CANCELLED' } });
    expect(await tick()).toBe(0);
  });

  it('sends nothing when alerts are off, Telegram is not linked, for staff, or for old news', async () => {
    const off = await registerAndSignIn(t);
    await t.prisma.user.update({ where: { id: off.user.id }, data: { telegramId: '201' } });
    expect((await off.agent.patch('/api/v1/profile').send({ telegramAlerts: false }).expect(200)).body.user.telegramAlerts).toBe(false);
    const unlinked = await registerAndSignIn(t);
    const staff = await createStaff(t);
    await t.prisma.user.update({ where: { id: staff.user.id }, data: { telegramId: '202' } });
    const on = await registerAndSignIn(t);
    await t.prisma.user.update({ where: { id: on.user.id }, data: { telegramId: '203' } });
    const note = { type: 'PAYMENT' as const, title: 'Payment verified', body: 'ok' };
    await t.prisma.notification.createMany({ data: [off, unlinked, staff].map((c) => ({ userId: c.user.id, ...note })) });
    await t.prisma.notification.create({ data: { userId: on.user.id, ...note, createdAt: minutes(-20) } });
    await t.prisma.notification.create({ data: { userId: on.user.id, type: 'SECURITY', title: 'Not an alert', body: 'x' } });
    expect(await tick()).toBe(0);
    await t.prisma.notification.create({ data: { userId: on.user.id, ...note } });
    expect(await tick()).toBe(1);
    expect(send).toHaveBeenCalledTimes(1);
  });
});
