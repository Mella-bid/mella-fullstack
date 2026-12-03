import { EmailService } from '../src/auth/email.service';
import { TelegramBotService } from '../src/auth/telegram-bot.service';
import { AppConfig, CONFIG } from '../src/config/configuration';
import { auctionPayload, createStaff, createTestApp, PNG, registerAndSignIn, resetDb, TestApp } from './helpers';

describe('Email codes (e2e)', () => {
  let t: TestApp;
  let config: AppConfig;
  let mail: jest.SpyInstance;
  let bot: jest.SpyInstance;
  beforeAll(async () => { t = await createTestApp(); config = t.app.get(CONFIG); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => {
    await resetDb(t.prisma);
    config.email = { apiKey: 'test', from: 'codes@example.com' };
    mail = jest.spyOn(t.app.get(EmailService), 'sendCode').mockResolvedValue(true);
    bot = jest.spyOn(t.app.get(TelegramBotService), 'send').mockResolvedValue(true);
  });
  afterEach(() => { config.email = undefined; mail.mockRestore(); bot.mockRestore(); });

  const code = () => mail.mock.calls[mail.mock.calls.length - 1][2] as string;
  const wrong = () => (code() === '000000' ? '111111' : '000000');
  const settle = async (calls: number) => {
    for (let i = 0; i < 100 && mail.mock.calls.length < calls; i++) await new Promise((r) => setTimeout(r, 20));
    await new Promise((r) => setTimeout(r, 100));
    expect(mail).toHaveBeenCalledTimes(calls);
  };
  async function auction() {
    const m = await createStaff(t, { departments: [{ key: 'AUCTIONS' }] });
    const id = (await m.agent.post('/api/v1/admin/auctions').send(auctionPayload()).expect(201)).body.id as string;
    await m.agent.post(`/api/v1/admin/auctions/${id}/images`).attach('images', PNG, 'a.png').expect(201);
    await m.agent.post(`/api/v1/admin/auctions/${id}/publish`).expect(200);
    return id;
  }

  it('lets people join an auction only after verifying, and says so before they pay', async () => {
    const id = await auction();
    const c = await registerAndSignIn(t);
    expect((await c.agent.get(`/api/v1/me/auctions/${id}`).expect(200)).body.needsVerification).toBe(true);
    expect((await c.agent.post(`/api/v1/auctions/${id}/register`).expect(403)).body.code).toBe('CONTACT_NOT_VERIFIED');

    await c.agent.post('/api/v1/profile/email/code').expect(200);
    expect(mail.mock.calls[0][0]).toBe(c.payload.email);
    await c.agent.post('/api/v1/profile/email/code').expect(429); // one a minute
    await c.agent.post('/api/v1/profile/email/verify').send({ code: wrong() }).expect(400);
    const done = await c.agent.post('/api/v1/profile/email/verify').send({ code: code() }).expect(200);
    expect(done.body.user.emailVerified).toBe(true);

    expect((await c.agent.get(`/api/v1/me/auctions/${id}`).expect(200)).body.needsVerification).toBe(false);
    await c.agent.post(`/api/v1/auctions/${id}/register`).expect(201);
  });

  it('accepts a verified phone instead, and asks for nothing while email is off', async () => {
    const id = await auction();
    const phone = await registerAndSignIn(t);
    await t.prisma.user.update({ where: { id: phone.user.id }, data: { phoneVerifiedAt: new Date() } });
    await phone.agent.post(`/api/v1/auctions/${id}/register`).expect(201);
    config.email = undefined;
    const plain = await registerAndSignIn(t);
    await plain.agent.post(`/api/v1/auctions/${id}/register`).expect(201);
    await plain.agent.post('/api/v1/profile/email/code').expect(503);
  });

  it('does not verify a new address with a code sent to the old one, or with a reset code', async () => {
    const c = await registerAndSignIn(t);
    await c.agent.post('/api/v1/profile/email/code').expect(200);
    const old = code();
    await c.agent.patch('/api/v1/profile/email').send({ newEmail: 'moved@example.com', currentPassword: c.payload.password }).expect(200);
    await c.agent.post('/api/v1/profile/email/verify').send({ code: old }).expect(400);

    await t.agent().post('/api/v1/auth/forgot-password').send({ identifier: 'moved@example.com' }).expect(200);
    await settle(2);
    if (code() !== old) await c.agent.post('/api/v1/profile/email/verify').send({ code: code() }).expect(400);
    expect((await t.prisma.user.findUniqueOrThrow({ where: { id: c.user.id } })).emailVerifiedAt).toBeNull();
  });

  it('resets a password by email for people without Telegram, which also verifies the address', async () => {
    const c = await registerAndSignIn(t);
    await t.agent().post('/api/v1/auth/forgot-password').send({ identifier: c.payload.phone }).expect(200);
    await settle(1);
    expect(mail.mock.calls[0][0]).toBe(c.payload.email);
    expect(bot).not.toHaveBeenCalled();
    const body = { identifier: c.payload.phone, code: code(), newPassword: 'Brand-new-pass-7', confirmPassword: 'Brand-new-pass-7' };
    await t.agent().post('/api/v1/auth/reset-password').send(body).expect(200);
    expect((await t.prisma.user.findUniqueOrThrow({ where: { id: c.user.id } })).emailVerifiedAt).not.toBeNull();
  });

  it('with Telegram linked, emails the code too only when the address is verified', async () => {
    const c = await registerAndSignIn(t);
    await t.prisma.user.update({ where: { id: c.user.id }, data: { telegramId: '7001' } });
    const ask = () => t.agent().post('/api/v1/auth/forgot-password').send({ identifier: c.payload.email }).expect(200);
    await ask();
    await settle(0);
    expect(bot).toHaveBeenCalledTimes(1);
    await t.prisma.oneTimeCode.deleteMany();
    await t.prisma.user.update({ where: { id: c.user.id }, data: { emailVerifiedAt: new Date() } });
    await ask();
    await settle(1);
    expect(bot).toHaveBeenCalledTimes(2);
  });
});
