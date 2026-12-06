import { Body, Controller, Get, HttpCode, INestApplication, Post } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { ThrottlerModule } from '@nestjs/throttler';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { ACCESS_COOKIE, REFRESH_COOKIE } from '../auth/cookies';
import { Public } from './decorators';
import { accountKey, AppThrottlerGuard, AuthRateLimit, throttlerOptions, userOrIpTracker } from './rate-limit';

const SECRET = 'rate-limit-spec-secret-rate-limit-spec-secret';

@Controller()
class FakeController {
  @Get('private') priv() { return { ok: true }; }

  @Public() @Get('public') pub() { return { ok: true }; }

  @Public() @AuthRateLimit({ perAccount: 2 }) @HttpCode(200) @Post('login')
  login(@Body() _body: unknown) { return { ok: true }; }

  @Public() @AuthRateLimit({ perAccount: 2, perIp: 3 }) @HttpCode(200) @Post('register')
  register(@Body() _body: unknown) { return { ok: true }; }
}

describe('rate limiting', () => {
  let app: INestApplication;
  let jwt: JwtService;
  const token = (sub: string, secret = SECRET) => jwt.sign({ sub, sid: 's' }, { secret });
  const hit = (n: number, send: () => request.Test) => Promise.all(Array.from({ length: n }, () => send())).then((rs) => rs.map((r) => r.status));

  beforeEach(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        JwtModule.register({ secret: SECRET }),
        ThrottlerModule.forRoot(throttlerOptions({ isTest: false, throttleLimit: 3, throttlePublicReadLimit: 6, throttleAuthIpLimit: 4 })),
      ],
      controllers: [FakeController],
      providers: [{ provide: APP_GUARD, useClass: AppThrottlerGuard }],
    }).compile();
    app = moduleRef.createNestApplication({ logger: false });
    app.use(cookieParser());
    await app.init();
    jwt = app.get(JwtService);
  });

  afterEach(() => app.close());

  it('counts signed-in customers separately even when they share one IP', async () => {
    const server = app.getHttpServer();
    const a = `${ACCESS_COOKIE}=${token('user-a')}`;
    const b = `${ACCESS_COOKIE}=${token('user-b')}`;
    expect(await hit(3, () => request(server).get('/private').set('Cookie', a))).toEqual([200, 200, 200]);
    expect((await request(server).get('/private').set('Cookie', a)).status).toBe(429);
    // Same IP, different account: still allowed.
    expect(await hit(3, () => request(server).get('/private').set('Cookie', b))).toEqual([200, 200, 200]);
  });

  it('falls back to the IP for anonymous requests and forged or foreign tokens', async () => {
    const server = app.getHttpServer();
    const forged = `${ACCESS_COOKIE}=${token('user-x', 'some-other-secret-some-other-secret-1234')}`;
    await hit(2, () => request(server).get('/private'));
    expect((await request(server).get('/private').set('Cookie', forged)).status).toBe(200);
    expect((await request(server).get('/private').set('Cookie', forged)).status).toBe(429);
  });

  it('gives public read-only pages the higher per-IP limit', async () => {
    const server = app.getHttpServer();
    expect(await hit(6, () => request(server).get('/public'))).toEqual(Array(6).fill(200));
    expect((await request(server).get('/public')).status).toBe(429);
  });

  it('limits sign-in per account and IP, under a shared per-IP ceiling', async () => {
    const server = app.getHttpServer();
    const login = (identifier: string) => request(server).post('/login').send({ identifier, password: 'x' });
    expect(await hit(2, () => login('a@mella.test'))).toEqual([200, 200]);
    expect((await login('A@Mella.test ')).status).toBe(429); // same account, case and spaces ignored
    expect(await hit(2, () => login('b@mella.test'))).toEqual([200, 200]); // another customer behind the same IP
    // 4 sign-ins from this IP now: the ceiling stops a fifth account.
    expect((await login('c@mella.test')).status).toBe(429);
  });

  it('lets a route set its own per-IP ceiling', async () => {
    const server = app.getHttpServer();
    const reg = (email: string) => request(server).post('/register').send({ email });
    expect(await hit(3, () => reg(`new${Math.random()}@mella.test`))).toEqual([200, 200, 200]);
    expect((await reg('another@mella.test')).status).toBe(429);
  });
});

describe('rate-limit trackers', () => {
  const ip = '203.0.113.7';

  it('uses the user id only when the token verifies', () => {
    const req = { ip, cookies: { [ACCESS_COOKIE]: 't' } };
    expect(userOrIpTracker(req, () => ({ sub: 'u1' }))).toBe('user:u1');
    expect(userOrIpTracker(req, () => { throw new Error('bad'); })).toBe(`ip:${ip}`);
    expect(userOrIpTracker({ ip }, () => ({ sub: 'u1' }))).toBe(`ip:${ip}`);
  });

  it('finds the account in the identifier, email, Telegram init data or refresh cookie', () => {
    const id = accountKey({ body: { identifier: ' Sam@Mella.test' } });
    expect(id).toBeDefined();
    expect(accountKey({ body: { email: 'sam@mella.test' } })).toBe(id);

    const tg = (userId: number) => `query_id=1&user=${encodeURIComponent(JSON.stringify({ id: userId }))}&hash=abc`;
    expect(accountKey({ body: { initData: tg(42) } })).toBe(accountKey({ body: { initData: tg(42) } }));
    expect(accountKey({ body: { initData: tg(42) } })).not.toBe(accountKey({ body: { initData: tg(43) } }));

    expect(accountKey({ body: {}, cookies: { [REFRESH_COOKIE]: 'rt1' } })).toBeDefined();
    expect(accountKey({ body: { initData: 'not init data' } })).toBeUndefined();
    expect(accountKey({})).toBeUndefined();
  });

  it('never keeps the raw identifier in the key', () => {
    expect(accountKey({ body: { identifier: 'sam@mella.test' } })).not.toContain('sam');
  });
});
