import request from 'supertest';
import { cookieValue, cookiesFrom, createTestApp, newUserPayload, registerAndSignIn, resetDb, TestApp } from './helpers';

describe('Authentication (e2e)', () => {
  let t: TestApp;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => { await resetDb(t.prisma); });

  describe('registration', () => {
    it('creates an account, sets HTTP-only cookies and never leaks secrets', async () => {
      const payload = newUserPayload({ email: 'Muluken@Example.com', phone: '0912 345 678', telegramUsername: '@Muluken_B' });
      const res = await t.agent().post('/api/v1/auth/register').send(payload).expect(201);

      expect(res.body.user).toMatchObject({
        fullName: payload.fullName, email: 'muluken@example.com', phone: '+251912345678',
        // A typed Telegram username is ignored: Telegram is only linked through the Mini App.
        telegramUsername: null, telegramLinked: false, status: 'ACTIVE', roles: ['CUSTOMER'],
      });
      const raw = JSON.stringify(res.body);
      expect(raw).not.toMatch(/passwordHash|argon2|refresh|"password"/i);

      const cookies = cookiesFrom(res);
      for (const name of ['mella_at', 'mella_rt', 'mella_auth']) {
        const c = cookies.find((x) => x.startsWith(`${name}=`));
        expect(c).toBeDefined();
        expect(c).toMatch(/HttpOnly/i);
        expect(c).toMatch(/SameSite=Lax/i);
      }
      expect(cookies.find((c) => c.startsWith('mella_rt='))).toMatch(/Path=\/api\/v1\/auth/);
    });

    it('stores an argon2id hash, never the password', async () => {
      const payload = newUserPayload();
      await t.agent().post('/api/v1/auth/register').send(payload).expect(201);
      const row = await t.prisma.user.findUniqueOrThrow({ where: { email: payload.email } });
      expect(row.passwordHash).toMatch(/^\$argon2id\$/);
      expect(row.passwordHash).not.toContain(payload.password);
    });

    it('creates a welcome notification and an activity entry', async () => {
      const { agent } = await registerAndSignIn(t);
      const n = await agent.get('/api/v1/notifications').expect(200);
      expect(n.body.items[0]).toMatchObject({ type: 'WELCOME' });
      expect(n.body.unreadCount).toBe(1);
      const a = await agent.get('/api/v1/activity').expect(200);
      expect(a.body.items.map((i: any) => i.action)).toContain('REGISTERED');
    });

    it.each([
      ['weak password', { password: 'short1', confirmPassword: 'short1' }, 'password'],
      ['password without a number', { password: 'onlyletterspassword', confirmPassword: 'onlyletterspassword' }, 'password'],
      ['mismatched confirmation', { confirmPassword: 'Different-pass1' }, 'confirmPassword'],
      ['terms not accepted', { acceptTerms: false }, 'acceptTerms'],
      ['invalid email', { email: 'not-an-email' }, 'email'],
      ['invalid phone', { phone: '12345' }, 'phone'],
      ['name too short', { fullName: 'A' }, 'fullName'],
    ])('rejects %s with a field error', async (_label, override, field) => {
      const res = await t.agent().post('/api/v1/auth/register').send(newUserPayload(override)).expect(400);
      expect(res.body.code).toBe('VALIDATION_FAILED');
      expect(res.body.fieldErrors[field]).toBeDefined();
    });

    it('rejects unknown fields (mass-assignment protection)', async () => {
      const res = await t.agent().post('/api/v1/auth/register').send({ ...newUserPayload(), roles: ['SUPER_ADMIN'] }).expect(400);
      expect(res.body.fieldErrors.roles).toBeDefined();
    });

    it('ignores a typed Telegram username (it could be anyone’s), so two accounts may send the same one', async () => {
      await t.agent().post('/api/v1/auth/register').send(newUserPayload({ telegramUsername: 'someone_else' })).expect(201);
      await t.agent().post('/api/v1/auth/register').send(newUserPayload({ telegramUsername: 'someone_else' })).expect(201);
      expect(await t.prisma.user.count({ where: { telegramUsername: { not: null } } })).toBe(0);
    });

    it('prevents duplicate email (case-insensitive) and phone (any format)', async () => {
      const first = newUserPayload({ email: 'dup@example.com', phone: '0911000111' });
      await t.agent().post('/api/v1/auth/register').send(first).expect(201);

      let res = await t.agent().post('/api/v1/auth/register').send(newUserPayload({ email: 'DUP@Example.com' })).expect(409);
      expect(res.body.fieldErrors.email).toBeDefined();
      res = await t.agent().post('/api/v1/auth/register').send(newUserPayload({ phone: '+251 911 000 111' })).expect(409);
      expect(res.body.fieldErrors.phone).toBeDefined();
    });
  });

  describe('login', () => {
    it.each([
      ['email', (p: any) => p.email.toUpperCase()],
      ['local phone format', (p: any) => p.phone],
      ['international phone format', (p: any) => `+251${p.phone.slice(1)}`],
    ])('signs in with %s', async (_label, pick) => {
      const { payload } = await registerAndSignIn(t);
      const res = await t.agent().post('/api/v1/auth/login').send({ identifier: pick(payload), password: payload.password }).expect(200);
      expect(res.body.user.email).toBe(payload.email);
      expect(cookieValue(res, 'mella_at')).toBeTruthy();
    });

    it('returns the same generic error for a wrong password and an unknown account', async () => {
      const { payload } = await registerAndSignIn(t);
      const wrong = await t.agent().post('/api/v1/auth/login').send({ identifier: payload.email, password: 'Wrong-pass-123' }).expect(401);
      const unknown = await t.agent().post('/api/v1/auth/login').send({ identifier: 'nobody@example.com', password: 'Wrong-pass-123' }).expect(401);
      expect(wrong.body.message).toBe(unknown.body.message);
      expect(wrong.body.code).toBe('INVALID_CREDENTIALS');
    });

    it('locks the account after repeated failures, even for the correct password', async () => {
      const { payload } = await registerAndSignIn(t);
      for (let i = 0; i < 5; i++) {
        await t.agent().post('/api/v1/auth/login').send({ identifier: payload.email, password: 'Wrong-pass-123' }).expect(401);
      }
      const locked = await t.agent().post('/api/v1/auth/login').send({ identifier: payload.email, password: payload.password }).expect(429);
      expect(locked.body.code).toBe('ACCOUNT_LOCKED');
      const acts = await t.prisma.activityLog.findMany({ where: { action: 'ACCOUNT_LOCKED' } });
      expect(acts).toHaveLength(1);
    });

    it('locks only the address that failed: the owner can still sign in from elsewhere', async () => {
      const { payload } = await registerAndSignIn(t);
      const from = (ip: string) => t.agent().post('/api/v1/auth/login').set('X-Forwarded-For', ip);
      for (let i = 0; i < 5; i++) await from('198.51.100.7').send({ identifier: payload.email, password: 'Wrong-pass-123' }).expect(401);
      expect((await from('198.51.100.7').send({ identifier: payload.email, password: payload.password }).expect(429)).body.code).toBe('ACCOUNT_LOCKED');
      await from('203.0.113.9').send({ identifier: payload.email, password: payload.password }).expect(200);
      const n = await t.prisma.notification.findFirstOrThrow({ where: { type: 'SECURITY' }, orderBy: { createdAt: 'desc' } });
      expect(n.body).toMatch(/You can still sign in/);
    });

    it('locks the whole account after too many failures spread over many addresses', async () => {
      const { payload } = await registerAndSignIn(t);
      const user = await t.prisma.user.findUniqueOrThrow({ where: { email: payload.email } });
      await t.prisma.user.update({ where: { id: user.id }, data: { failedLoginAttempts: 49 } });
      await t.agent().post('/api/v1/auth/login').set('X-Forwarded-For', '198.51.100.20').send({ identifier: payload.email, password: 'Wrong-pass-123' }).expect(401);
      const locked = await t.agent().post('/api/v1/auth/login').set('X-Forwarded-For', '203.0.113.30').send({ identifier: payload.email, password: payload.password }).expect(429);
      expect(locked.body.code).toBe('ACCOUNT_LOCKED');
    });

    it('locks an unknown identifier the same way, so a lock does not reveal an account', async () => {
      for (let i = 0; i < 5; i++) await t.agent().post('/api/v1/auth/login').send({ identifier: 'nobody@example.com', password: 'Wrong-pass-123' }).expect(401);
      const res = await t.agent().post('/api/v1/auth/login').send({ identifier: 'Nobody@Example.com', password: 'Wrong-pass-123' }).expect(429);
      expect(res.body.code).toBe('ACCOUNT_LOCKED');
      const rows = await t.prisma.loginThrottle.findMany();
      expect(JSON.stringify(rows)).not.toContain('nobody');
    });

    it('counts parallel failures exactly', async () => {
      const { payload } = await registerAndSignIn(t);
      await Promise.all(Array.from({ length: 4 }, () => t.agent().post('/api/v1/auth/login').send({ identifier: payload.email, password: 'Wrong-pass-123' })));
      const user = await t.prisma.user.findUniqueOrThrow({ where: { email: payload.email } });
      expect(user.failedLoginAttempts).toBe(4);
      expect((await t.prisma.loginThrottle.findFirstOrThrow()).failedAttempts).toBe(4);
    });

    it('resets the failure counter after a successful sign-in', async () => {
      const { payload } = await registerAndSignIn(t);
      for (let i = 0; i < 3; i++) await t.agent().post('/api/v1/auth/login').send({ identifier: payload.email, password: 'Wrong-pass-123' }).expect(401);
      await t.agent().post('/api/v1/auth/login').send({ identifier: payload.email, password: payload.password }).expect(200);
      for (let i = 0; i < 3; i++) await t.agent().post('/api/v1/auth/login').send({ identifier: payload.email, password: 'Wrong-pass-123' }).expect(401);
      await t.agent().post('/api/v1/auth/login').send({ identifier: payload.email, password: payload.password }).expect(200);
    });

    it('blocks suspended accounts', async () => {
      const { payload } = await registerAndSignIn(t);
      await t.prisma.user.update({ where: { email: payload.email }, data: { status: 'SUSPENDED' } });
      const res = await t.agent().post('/api/v1/auth/login').send({ identifier: payload.email, password: payload.password }).expect(403);
      expect(res.body.code).toBe('ACCOUNT_INACTIVE');
    });

    it('uses a persistent refresh cookie only when "remember me" is on', async () => {
      const { payload } = await registerAndSignIn(t);
      const on = await t.agent().post('/api/v1/auth/login').send({ identifier: payload.email, password: payload.password, rememberMe: true }).expect(200);
      const off = await t.agent().post('/api/v1/auth/login').send({ identifier: payload.email, password: payload.password }).expect(200);
      expect(cookiesFrom(on).find((c) => c.startsWith('mella_rt='))).toMatch(/Expires=/i);
      expect(cookiesFrom(off).find((c) => c.startsWith('mella_rt='))).not.toMatch(/Expires=|Max-Age=/i);
    });
  });

  describe('protected endpoints', () => {
    it.each(['/api/v1/auth/me', '/api/v1/profile', '/api/v1/sessions', '/api/v1/notifications', '/api/v1/activity'])(
      'GET %s requires authentication', async (path) => {
        const res = await t.agent().get(path).expect(401);
        expect(res.body.code).toBe('UNAUTHENTICATED');
      },
    );

    it('rejects a tampered access token', async () => {
      const { agent } = await registerAndSignIn(t);
      const res = await request(t.server).get('/api/v1/auth/me').set('Cookie', 'mella_at=eyJhbGciOiJIUzI1NiJ9.e30.forged').expect(401);
      expect(res.body.code).toBe('TOKEN_EXPIRED');
      await agent.get('/api/v1/auth/me').expect(200);
    });

    it('returns the current user for a valid session', async () => {
      const { agent, payload } = await registerAndSignIn(t);
      const res = await agent.get('/api/v1/auth/me').expect(200);
      expect(res.body.user.email).toBe(payload.email);
    });

    it('leaves health checks public', async () => {
      await t.agent().get('/api/v1/health').expect(200);
      const ready = await t.agent().get('/api/v1/health/ready').expect(200);
      expect(ready.body.database).toBe('up');
    });
  });

  describe('refresh-token rotation', () => {
    it('issues a new refresh token each time and keeps the session alive', async () => {
      const { payload } = await registerAndSignIn(t);
      const login = await t.agent().post('/api/v1/auth/login').send({ identifier: payload.email, password: payload.password }).expect(200);
      const rt1 = cookieValue(login, 'mella_rt')!;
      const r = await request(t.server).post('/api/v1/auth/refresh').set('Cookie', `mella_rt=${rt1}`).expect(200);
      const rt2 = cookieValue(r, 'mella_rt')!;
      expect(rt2).toBeTruthy();
      expect(rt2).not.toBe(rt1);
      expect(cookieValue(r, 'mella_at')).toBeTruthy();
      await request(t.server).post('/api/v1/auth/refresh').set('Cookie', `mella_rt=${rt2}`).expect(200);
    });

    it('stores only a hash of refresh tokens', async () => {
      const { payload } = await registerAndSignIn(t);
      const login = await t.agent().post('/api/v1/auth/login').send({ identifier: payload.email, password: payload.password }).expect(200);
      const rt = cookieValue(login, 'mella_rt')!;
      const rows = await t.prisma.refreshToken.findMany();
      expect(rows.length).toBeGreaterThan(0);
      expect(rows.some((r) => r.tokenHash === rt)).toBe(false);
      expect(rows.every((r) => /^[0-9a-f]{64}$/.test(r.tokenHash))).toBe(true);
    });

    it('revokes the whole session when an old token is replayed', async () => {
      const { payload } = await registerAndSignIn(t);
      const login = await t.agent().post('/api/v1/auth/login').send({ identifier: payload.email, password: payload.password }).expect(200);
      const rtA = cookieValue(login, 'mella_rt')!;
      const atA = cookieValue(login, 'mella_at')!;
      const next = await request(t.server).post('/api/v1/auth/refresh').set('Cookie', `mella_rt=${rtA}`).expect(200);
      const rtB = cookieValue(next, 'mella_rt')!;

      // Pretend the rotation happened a minute ago, i.e. outside the multi-tab grace window.
      await t.prisma.refreshToken.updateMany({ where: { usedAt: { not: null } }, data: { usedAt: new Date(Date.now() - 60_000) } });

      await request(t.server).post('/api/v1/auth/refresh').set('Cookie', `mella_rt=${rtA}`).expect(401);
      await request(t.server).post('/api/v1/auth/refresh').set('Cookie', `mella_rt=${rtB}`).expect(401); // descendant is dead too
      await request(t.server).get('/api/v1/auth/me').set('Cookie', `mella_at=${atA}`).expect(401); // access token too
      expect(await t.prisma.activityLog.count({ where: { action: 'TOKEN_REUSE_DETECTED' } })).toBe(1);
    });

    it('does not revoke on a near-simultaneous replay (multi-tab race)', async () => {
      const { payload } = await registerAndSignIn(t);
      const login = await t.agent().post('/api/v1/auth/login').send({ identifier: payload.email, password: payload.password }).expect(200);
      const rtA = cookieValue(login, 'mella_rt')!;
      const next = await request(t.server).post('/api/v1/auth/refresh').set('Cookie', `mella_rt=${rtA}`).expect(200);
      const raced = await request(t.server).post('/api/v1/auth/refresh').set('Cookie', `mella_rt=${rtA}`).expect(409);
      expect(raced.body.code).toBe('REFRESH_RACE');
      // The loser must not delete the cookies: the winner's new ones may already be in the browser.
      expect(cookiesFrom(raced).filter((c) => /^mella_(at|rt|auth)=/.test(c))).toEqual([]);
      await request(t.server).post('/api/v1/auth/refresh').set('Cookie', `mella_rt=${cookieValue(next, 'mella_rt')}`).expect(200);
      expect(await t.prisma.session.count({ where: { revokedAt: { not: null } } })).toBe(0);
    });

    it('ends the session on sign-out even after the access cookie has lapsed', async () => {
      const { payload } = await registerAndSignIn(t);
      const login = await t.agent().post('/api/v1/auth/login').send({ identifier: payload.email, password: payload.password }).expect(200);
      const rt = cookieValue(login, 'mella_rt')!;
      // Only the refresh cookie is left, as in a browser 15 minutes later.
      await request(t.server).post('/api/v1/auth/logout').set('Cookie', `mella_rt=${rt}`).expect(200);
      const session = await t.prisma.session.findFirstOrThrow({ orderBy: { createdAt: 'desc' } });
      expect(session.revokedReason).toBe('logout');
      await request(t.server).post('/api/v1/auth/refresh').set('Cookie', `mella_rt=${rt}`).expect(401);
    });

    it('rejects missing and expired refresh tokens', async () => {
      await t.agent().post('/api/v1/auth/refresh').expect(401);
      const { payload } = await registerAndSignIn(t);
      const login = await t.agent().post('/api/v1/auth/login').send({ identifier: payload.email, password: payload.password }).expect(200);
      await t.prisma.session.updateMany({ data: { expiresAt: new Date(Date.now() - 1000) } });
      await request(t.server).post('/api/v1/auth/refresh').set('Cookie', `mella_rt=${cookieValue(login, 'mella_rt')}`).expect(401);
    });
  });

  describe('logout', () => {
    it('clears cookies and revokes the session server-side', async () => {
      const { payload } = await registerAndSignIn(t);
      const agent = t.agent();
      const login = await agent.post('/api/v1/auth/login').send({ identifier: payload.email, password: payload.password }).expect(200);
      const at = cookieValue(login, 'mella_at')!;
      const out = await agent.post('/api/v1/auth/logout').expect(200);
      expect(cookiesFrom(out).filter((c) => /Expires=Thu, 01 Jan 1970/i.test(c))).toHaveLength(3);
      await agent.get('/api/v1/auth/me').expect(401);
      // the old access token is useless even though it has not expired
      await request(t.server).get('/api/v1/auth/me').set('Cookie', `mella_at=${at}`).expect(401);
    });

    it('is harmless when nobody is signed in', async () => {
      await t.agent().post('/api/v1/auth/logout').expect(200);
    });
  });

  describe('request hardening', () => {
    it('refuses unsafe requests from a foreign origin (CSRF defence)', async () => {
      const res = await request(t.server).post('/api/v1/auth/login').set('Origin', 'https://evil.example').send({ identifier: 'a@b.co', password: 'x' }).expect(403);
      expect(res.body.message).toMatch(/origin/i);
    });

    it('accepts requests from the configured frontend origin', async () => {
      await request(t.server).post('/api/v1/auth/login').set('Origin', 'http://localhost:3000').send({ identifier: 'a@b.co', password: 'x' }).expect(401);
    });

    it('sends security headers and hides the framework', async () => {
      const res = await t.agent().get('/api/v1/health').expect(200);
      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.headers['x-powered-by']).toBeUndefined();
      expect(res.headers['x-request-id']).toBeDefined();
    });

    it('returns a structured error body without stack traces', async () => {
      const res = await t.agent().get('/api/v1/nope').expect(404);
      expect(res.body).toMatchObject({ statusCode: 404 });
      expect(JSON.stringify(res.body)).not.toMatch(/at .*\.ts|node_modules/);
    });
  });
});
