import { TelegramBotService } from '../src/auth/telegram-bot.service';
import { createStaff, createTestApp, registerAndSignIn, resetDb, TestApp } from './helpers';

const NEW_PASSWORD = 'Brand-new-pass-7';

describe('Forgot password by Telegram (e2e)', () => {
  let t: TestApp;
  let send: jest.SpyInstance;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => {
    await resetDb(t.prisma);
    send = jest.spyOn(t.app.get(TelegramBotService), 'send').mockResolvedValue(true);
  });
  afterEach(() => send.mockRestore());

  const ask = (identifier: string) => t.agent().post('/api/v1/auth/forgot-password').send({ identifier }).expect(200);
  const reset = (identifier: string, code: string, password = NEW_PASSWORD) =>
    t.agent().post('/api/v1/auth/reset-password').send({ identifier, code, newPassword: password, confirmPassword: password });
  /** The request is handled in the background: wait for the message (or make sure none comes). */
  const settle = async (calls: number) => {
    for (let i = 0; i < 100 && send.mock.calls.length < calls; i++) await new Promise((r) => setTimeout(r, 20));
    await new Promise((r) => setTimeout(r, 100));
    expect(send).toHaveBeenCalledTimes(calls);
  };
  const lastCode = () => /<code>(\d{6})<\/code>/.exec(send.mock.calls[send.mock.calls.length - 1][1] as string)![1];
  const wrong = (code: string) => (code === '000000' ? '111111' : '000000');

  async function linkedCustomer(telegramId = '5001') {
    const c = await registerAndSignIn(t);
    await t.prisma.user.update({ where: { id: c.user.id }, data: { telegramId } });
    return c;
  }
  const cooledDown = () => t.prisma.passwordReset.updateMany({ data: { createdAt: new Date(Date.now() - 120_000) } });

  it('sends a code to the linked Telegram, sets the new password and signs every device out', async () => {
    const c = await linkedCustomer();
    await ask(c.payload.phone);
    await settle(1);
    expect(send.mock.calls[0][0]).toBe('5001');
    const row = await t.prisma.passwordReset.findFirstOrThrow();
    expect(row.codeHash).not.toContain(lastCode());

    await reset(c.payload.phone, lastCode()).expect(200);
    await c.agent.get('/api/v1/auth/me').expect(401);
    await c.agent.post('/api/v1/auth/refresh').expect(401);
    await t.agent().post('/api/v1/auth/login').send({ identifier: c.payload.email, password: c.payload.password }).expect(401);
    await t.agent().post('/api/v1/auth/login').send({ identifier: c.payload.email, password: NEW_PASSWORD }).expect(200);
    await reset(c.payload.phone, lastCode(), 'Another-pass-88').expect(400); // one use only
  });

  it('answers the same for unknown, unlinked, staff and suspended accounts, and sends nothing', async () => {
    const unlinked = await registerAndSignIn(t);
    const staff = await createStaff(t, { departments: [{ key: 'FINANCE' }] });
    await t.prisma.user.update({ where: { id: staff.user.id }, data: { telegramId: '5002' } });
    const suspended = await linkedCustomer('5003');
    await t.prisma.user.update({ where: { id: suspended.user.id }, data: { status: 'SUSPENDED' } });
    for (const id of ['nobody@example.com', unlinked.payload.email, staff.user.email, suspended.payload.email]) {
      expect((await ask(id)).body).toEqual({ ok: true });
      expect((await reset(id, '123456').expect(400)).body.code).toBe('RESET_CODE_INVALID');
    }
    await settle(0);
  });

  it('stops after 5 wrong guesses, even when they arrive together', async () => {
    const c = await linkedCustomer();
    await ask(c.payload.email);
    await settle(1);
    const code = lastCode();
    await Promise.all(Array.from({ length: 8 }, () => reset(c.payload.email, wrong(code)).expect(400)));
    expect((await t.prisma.passwordReset.findFirstOrThrow()).attempts).toBe(5);
    await reset(c.payload.email, code).expect(400);
  });

  it('refuses expired codes, replaced codes, and codes sent to a Telegram account that is no longer linked', async () => {
    const c = await linkedCustomer();
    await ask(c.payload.email);
    await settle(1);
    const first = lastCode();
    await cooledDown();
    await ask(c.payload.email);
    await settle(2);
    const second = lastCode();
    if (first !== second) await reset(c.payload.email, first).expect(400);

    await t.prisma.user.update({ where: { id: c.user.id }, data: { telegramId: '9999' } });
    await reset(c.payload.email, second).expect(400);
    await t.prisma.user.update({ where: { id: c.user.id }, data: { telegramId: '5001' } });
    await t.prisma.passwordReset.updateMany({ data: { expiresAt: new Date(Date.now() - 1000) } });
    await reset(c.payload.email, second).expect(400);
  });

  it('limits how often codes are sent, but not after a failed delivery', async () => {
    const c = await linkedCustomer();
    send.mockResolvedValueOnce(false);
    await ask(c.payload.email);
    await settle(1);
    expect(await t.prisma.passwordReset.count()).toBe(0);

    await Promise.all([ask(c.payload.email), ask(c.payload.email), ask(c.payload.email)]);
    await settle(2); // one code per minute
    for (let i = 0; i < 4; i++) { await cooledDown(); await ask(c.payload.email); await settle(3 + i); }
    await cooledDown();
    await ask(c.payload.email);
    await settle(6); // five a day
  });

  it('checks the new password before spending a guess', async () => {
    const c = await linkedCustomer();
    await ask(c.payload.email);
    await settle(1);
    expect((await reset(c.payload.email, lastCode(), 'short1').expect(400)).body.fieldErrors.newPassword).toBeDefined();
    await reset(c.payload.email, lastCode()).expect(200);
  });
});
