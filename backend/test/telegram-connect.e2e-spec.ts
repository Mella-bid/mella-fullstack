import request from 'supertest';
import { EmailService } from '../src/auth/email.service';
import { TelegramBotService } from '../src/auth/telegram-bot.service';
import { createTestApp, registerAndSignIn, resetDb, TestApp } from './helpers';

describe('Connect Telegram from the website (e2e)', () => {
  let t: TestApp;
  let send: jest.SpyInstance;
  let secret: string;
  beforeAll(async () => {
    t = await createTestApp();
    secret = t.app.get(TelegramBotService).webhookSecret!;
  });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => {
    await resetDb(t.prisma);
    send = jest.spyOn(t.app.get(TelegramBotService), 'send').mockResolvedValue(true);
  });
  afterEach(() => send.mockRestore());

  const start = (param: string | null, from: Record<string, unknown> = { id: 777, username: 'Abebe_K', first_name: 'Abebe' }, header = secret) =>
    request(t.server).post('/api/v1/telegram/webhook').set('X-Telegram-Bot-Api-Secret-Token', header)
      .send({ update_id: 1, message: { text: param ? `/start ${param}` : '/start', chat: { id: from.id, type: 'private' }, from } });
  const sentTo = (id: string) => send.mock.calls.filter(([to]) => to === id).map(([, text]) => String(text));

  async function begin() {
    const c = await registerAndSignIn(t);
    const res = await c.agent.post('/api/v1/profile/telegram/connect').expect(201);
    return { ...c, id: res.body.id as string, param: res.body.startParam as string, res };
  }

  it('links after Start in the bot and the owner’s approval on the website', async () => {
    const c = await begin();
    expect(c.res.body).toMatchObject({ status: 'waiting', telegram: null });
    expect(c.param).toMatch(/^c_[A-Za-z0-9_-]{43,62}$/);
    // Only a hash is stored.
    expect(JSON.stringify(await t.prisma.telegramLinkRequest.findMany())).not.toContain(c.param.slice(2));

    await start(c.param).expect(200);
    expect(sentTo('777')[0]).toMatch(/Almost done/);
    const seen = await c.agent.get(`/api/v1/profile/telegram/connect/${c.id}`).expect(200);
    expect(seen.body).toMatchObject({ status: 'started', telegram: { username: 'abebe_k', name: 'Abebe' } });

    // Not linked until the owner says yes.
    expect((await t.prisma.user.findUniqueOrThrow({ where: { id: c.user.id } })).telegramId).toBeNull();

    const done = await c.agent.post(`/api/v1/profile/telegram/connect/${c.id}/confirm`).expect(200);
    expect(done.body).toMatchObject({ status: 'linked', user: { telegramLinked: true, telegramUsername: 'abebe_k' } });
    const user = await t.prisma.user.findUniqueOrThrow({ where: { id: c.user.id } });
    expect(user.telegramId).toBe('777');
    expect(sentTo('777').at(-1)).toMatch(/Connected/);
    expect(await t.prisma.notification.count({ where: { userId: c.user.id, type: 'SECURITY' } })).toBe(1);
    expect(await t.prisma.activityLog.count({ where: { userId: c.user.id, action: 'TELEGRAM_CHANGED' } })).toBe(1);

    // A Start repeated by Telegram (a retry) changes nothing.
    await start(c.param).expect(200);
    expect(sentTo('777').at(-1)).toMatch(/expired or was already used/);
  });

  it('refuses webhook calls without Telegram’s secret', async () => {
    const c = await begin();
    await start(c.param, undefined, 'wrong-secret').expect(401);
    await request(t.server).post('/api/v1/telegram/webhook').send({ message: { text: `/start ${c.param}` } }).expect(401);
    expect((await t.prisma.telegramLinkRequest.findUniqueOrThrow({ where: { id: c.id } })).startedAt).toBeNull();
  });

  it('keeps the first Telegram account to press Start; a second one is refused', async () => {
    const c = await begin();
    await start(c.param, { id: 111, first_name: 'First' }).expect(200);
    await start(c.param, { id: 222, first_name: 'Thief' }).expect(200);
    expect(sentTo('222')[0]).toMatch(/expired or was already used/);
    const row = await t.prisma.telegramLinkRequest.findUniqueOrThrow({ where: { id: c.id } });
    expect(row.telegramId).toBe('111');
  });

  it('lets the owner decline, and tells the Telegram account', async () => {
    const c = await begin();
    await start(c.param, { id: 333, first_name: 'Stranger' }).expect(200);
    await c.agent.post(`/api/v1/profile/telegram/connect/${c.id}/cancel`).expect(200);
    expect(sentTo('333').at(-1)).toMatch(/did not approve/);
    await c.agent.post(`/api/v1/profile/telegram/connect/${c.id}/confirm`).expect(409);
    expect((await t.prisma.user.findUniqueOrThrow({ where: { id: c.user.id } })).telegramId).toBeNull();
  });

  it('cannot be confirmed before Start, after expiry, or by another account', async () => {
    const c = await begin();
    await c.agent.post(`/api/v1/profile/telegram/connect/${c.id}/confirm`).expect(409);
    await start(c.param).expect(200);
    const other = await registerAndSignIn(t);
    await other.agent.get(`/api/v1/profile/telegram/connect/${c.id}`).expect(404);
    await other.agent.post(`/api/v1/profile/telegram/connect/${c.id}/confirm`).expect(404);
    await t.prisma.telegramLinkRequest.update({ where: { id: c.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    expect((await c.agent.get(`/api/v1/profile/telegram/connect/${c.id}`).expect(200)).body.status).toBe('expired');
    await c.agent.post(`/api/v1/profile/telegram/connect/${c.id}/confirm`).expect(409);
  });

  it('refuses an expired link in the bot', async () => {
    const c = await begin();
    await t.prisma.telegramLinkRequest.update({ where: { id: c.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    await start(c.param).expect(200);
    expect(sentTo('777')[0]).toMatch(/expired/);
    expect((await t.prisma.telegramLinkRequest.findUniqueOrThrow({ where: { id: c.id } })).startedAt).toBeNull();
  });

  it('a new link replaces the previous one', async () => {
    const c = await begin();
    await c.agent.post('/api/v1/profile/telegram/connect').expect(201);
    await start(c.param).expect(200);
    expect(sentTo('777')[0]).toMatch(/expired or was already used/);
  });

  it('will not move a Telegram account that belongs to someone else', async () => {
    const owner = await registerAndSignIn(t);
    await t.prisma.user.update({ where: { id: owner.user.id }, data: { telegramId: '777' } });
    const c = await begin();
    await start(c.param).expect(200);
    expect(sentTo('777')[0]).toMatch(/already connected to another Mella account/);
    const seen = await c.agent.get(`/api/v1/profile/telegram/connect/${c.id}`).expect(200);
    expect(seen.body.problem).toBe('TELEGRAM_ALREADY_LINKED');
    const res = await c.agent.post(`/api/v1/profile/telegram/connect/${c.id}/confirm`).expect(409);
    expect(res.body.code).toBe('TELEGRAM_ALREADY_LINKED');
  });

  it('greets a plain Start and ignores other messages', async () => {
    await start(null).expect(200);
    expect(sentTo('777')[0]).toMatch(/Welcome to Mella/);
    await request(t.server).post('/api/v1/telegram/webhook').set('X-Telegram-Bot-Api-Secret-Token', secret)
      .send({ message: { text: 'hello', chat: { id: 1, type: 'private' }, from: { id: 1 } } }).expect(200);
    await request(t.server).post('/api/v1/telegram/webhook').set('X-Telegram-Bot-Api-Secret-Token', secret).send({ edited_message: {} }).expect(200);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('emails the owner when Telegram is connected', async () => {
    const email = t.app.get(EmailService);
    const configured = jest.spyOn(email, 'configured', 'get').mockReturnValue(true);
    const notice = jest.spyOn(email, 'sendNotice').mockResolvedValue(true);
    try {
      const c = await begin();
      await start(c.param).expect(200);
      await c.agent.post(`/api/v1/profile/telegram/connect/${c.id}/confirm`).expect(200);
      expect(notice).toHaveBeenCalledWith(expect.any(String), expect.stringMatching(/Telegram connected/), expect.stringMatching(/@abebe_k/));
    } finally { configured.mockRestore(); notice.mockRestore(); }
  });

  it('needs a signed-in user to create a link', async () => {
    await t.agent().post('/api/v1/profile/telegram/connect').expect(401);
  });
});
