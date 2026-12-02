import { dataCheckString, signInitData } from '../src/auth/telegram-init-data';
import { cookieValue, createStaff, createTestApp, registerAndSignIn, resetDb, TestApp } from './helpers';

const TOKEN = process.env.TELEGRAM_BOT_TOKEN!;

/** Mini App init data for a Telegram user, signed the way Telegram signs it. */
function initData(tg: { id: number; username?: string; first_name?: string }, opts: { token?: string; ageSeconds?: number } = {}) {
  const params = new URLSearchParams({
    query_id: 'AAHtest',
    user: JSON.stringify({ first_name: 'Abel', ...tg }),
    auth_date: String(Math.floor(Date.now() / 1000) - (opts.ageSeconds ?? 30)),
  });
  params.set('hash', signInitData(dataCheckString(params), opts.token ?? TOKEN));
  return params.toString();
}

describe('Telegram linking and sign-in (e2e)', () => {
  let t: TestApp;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => { await resetDb(t.prisma); });

  it('links the Telegram account proved by Telegram, then signs in with one tap', async () => {
    const { agent, payload, user } = await registerAndSignIn(t);
    const linked = await agent.post('/api/v1/profile/telegram').send({ initData: initData({ id: 512398771, username: 'Abel_M' }) }).expect(200);
    expect(linked.body.user).toMatchObject({ telegramLinked: true, telegramUsername: 'abel_m' });
    const row = await t.prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(row.telegramId).toBe('512398771');
    expect(await t.prisma.notification.count({ where: { userId: user.id, title: 'Telegram linked' } })).toBe(1);

    // Later, in the Mini App: no password needed.
    const res = await t.agent().post('/api/v1/auth/telegram').send({ initData: initData({ id: 512398771, username: 'abel_new_name' }) }).expect(200);
    expect(res.body.user.email).toBe(payload.email);
    expect(res.body.user.telegramUsername).toBe('abel_new_name'); // the display copy follows Telegram
    expect(cookieValue(res, 'mella_at')).toBeTruthy();
    const login = await t.prisma.activityLog.findFirstOrThrow({ where: { userId: user.id, action: 'LOGIN_SUCCEEDED' }, orderBy: { createdAt: 'desc' } });
    expect(login.metadata).toMatchObject({ method: 'telegram' });

    // And signing in by the (now verified) username works with a password too.
    await t.agent().post('/api/v1/auth/login').send({ identifier: '@abel_new_name', password: payload.password }).expect(200);
  });

  it('rejects forged, tampered and old Telegram data', async () => {
    const { agent } = await registerAndSignIn(t);
    const forged = await agent.post('/api/v1/profile/telegram').send({ initData: initData({ id: 1 }, { token: '999999:SomeOtherBotTokenSomeOtherBotToken12' }) }).expect(400);
    expect(forged.body.code).toBe('TELEGRAM_INVALID');
    const tampered = initData({ id: 1 }).replace('%22id%22%3A1', '%22id%22%3A2');
    expect((await agent.post('/api/v1/profile/telegram').send({ initData: tampered }).expect(400)).body.code).toBe('TELEGRAM_INVALID');
    const old = await t.agent().post('/api/v1/auth/telegram').send({ initData: initData({ id: 1 }, { ageSeconds: 2 * 3600 }) }).expect(401);
    expect(old.body.code).toBe('TELEGRAM_EXPIRED');
    expect(await t.prisma.user.count({ where: { telegramId: { not: null } } })).toBe(0);
  });

  it('never lets one Telegram account be linked to two Mella accounts', async () => {
    const a = await registerAndSignIn(t);
    const b = await registerAndSignIn(t);
    await a.agent.post('/api/v1/profile/telegram').send({ initData: initData({ id: 42, username: 'shared' }) }).expect(200);
    const res = await b.agent.post('/api/v1/profile/telegram').send({ initData: initData({ id: 42, username: 'shared' }) }).expect(409);
    expect(res.body.code).toBe('TELEGRAM_ALREADY_LINKED');
  });

  it('frees a username that moved to another Telegram account', async () => {
    const a = await registerAndSignIn(t);
    const b = await registerAndSignIn(t);
    await a.agent.post('/api/v1/profile/telegram').send({ initData: initData({ id: 1, username: 'cool_name' }) }).expect(200);
    // A's Telegram dropped the name; B's Telegram account took it.
    await b.agent.post('/api/v1/profile/telegram').send({ initData: initData({ id: 2, username: 'cool_name' }) }).expect(200);
    expect((await t.prisma.user.findUniqueOrThrow({ where: { id: a.user.id } })).telegramUsername).toBeNull();
    expect((await t.prisma.user.findUniqueOrThrow({ where: { id: b.user.id } })).telegramUsername).toBe('cool_name');
  });

  it('explains when nothing is linked yet, and keeps staff on passwords', async () => {
    const none = await t.agent().post('/api/v1/auth/telegram').send({ initData: initData({ id: 777 }) }).expect(404);
    expect(none.body.code).toBe('TELEGRAM_NOT_LINKED');

    const staff = await createStaff(t, { departments: [{ key: 'FINANCE' }] });
    await staff.agent.post('/api/v1/profile/telegram').send({ initData: initData({ id: 888 }) }).expect(200); // linking is fine
    const res = await t.agent().post('/api/v1/auth/telegram').send({ initData: initData({ id: 888 }) }).expect(403);
    expect(res.body.code).toBe('TELEGRAM_SIGNIN_CUSTOMERS_ONLY');
  });

  it('unlinks, after which one-tap sign-in stops working', async () => {
    const { agent } = await registerAndSignIn(t);
    await agent.post('/api/v1/profile/telegram').send({ initData: initData({ id: 99, username: 'bye' }) }).expect(200);
    const res = await agent.delete('/api/v1/profile/telegram').expect(200);
    expect(res.body.user).toMatchObject({ telegramLinked: false, telegramUsername: null });
    await t.agent().post('/api/v1/auth/telegram').send({ initData: initData({ id: 99 }) }).expect(404);
  });

  it('refuses a suspended customer', async () => {
    const { agent, user } = await registerAndSignIn(t);
    await agent.post('/api/v1/profile/telegram').send({ initData: initData({ id: 5 }) }).expect(200);
    await t.prisma.user.update({ where: { id: user.id }, data: { status: 'SUSPENDED' } });
    expect((await t.agent().post('/api/v1/auth/telegram').send({ initData: initData({ id: 5 }) }).expect(403)).body.code).toBe('ACCOUNT_INACTIVE');
  });
});
