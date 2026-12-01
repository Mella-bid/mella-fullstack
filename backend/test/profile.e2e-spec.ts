import { createTestApp, registerAndSignIn, resetDb, TestApp, newUserPayload } from './helpers';

// 1x1 transparent PNG
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

describe('Profile, sessions & notifications (e2e)', () => {
  let t: TestApp;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => { await resetDb(t.prisma); });

  describe('profile details', () => {
    it('returns the profile without secrets', async () => {
      const { agent, payload } = await registerAndSignIn(t);
      const res = await agent.get('/api/v1/profile').expect(200);
      expect(res.body.user).toMatchObject({ email: payload.email, status: 'ACTIVE', avatarUrl: null });
      expect(res.body.user.createdAt).toBeDefined();
      expect(JSON.stringify(res.body)).not.toMatch(/passwordHash/i);
    });

    it('updates the name and persists it', async () => {
      const { agent } = await registerAndSignIn(t);
      await agent.patch('/api/v1/profile').send({ fullName: '  Muluken Bekele ' }).expect(200);
      const res = await agent.get('/api/v1/profile').expect(200);
      expect(res.body.user.fullName).toBe('Muluken Bekele');
    });

    it('validates profile fields', async () => {
      const { agent } = await registerAndSignIn(t);
      const res = await agent.patch('/api/v1/profile').send({ fullName: 'x' }).expect(400);
      expect(res.body.fieldErrors.fullName).toBeDefined();
      await agent.patch('/api/v1/profile').send({ isAdmin: true }).expect(400);
    });

    it('sets, changes and removes the Telegram username', async () => {
      const { agent } = await registerAndSignIn(t, { telegramUsername: '' });
      let res = await agent.patch('/api/v1/profile').send({ telegramUsername: '@Mella_Fan' }).expect(200);
      expect(res.body.user.telegramUsername).toBe('mella_fan');
      res = await agent.patch('/api/v1/profile').send({ telegramUsername: '' }).expect(200);
      expect(res.body.user.telegramUsername).toBeNull();
    });

    it('stores the language chosen at sign-up and when switching', async () => {
      const { agent } = await registerAndSignIn(t, { preferredLanguage: 'am' });
      let res = await agent.get('/api/v1/profile').expect(200);
      expect(res.body.user.preferredLanguage).toBe('am');
      res = await agent.patch('/api/v1/profile').send({ preferredLanguage: 'om' }).expect(200);
      expect(res.body.user.preferredLanguage).toBe('om');
      res = await agent.patch('/api/v1/profile').send({ preferredLanguage: 'fr' }).expect(400);
      expect(res.body.fieldErrors.preferredLanguage).toBeDefined();
    });

    it('starts with no language until one is chosen', async () => {
      const { agent } = await registerAndSignIn(t);
      const res = await agent.get('/api/v1/profile').expect(200);
      expect(res.body.user.preferredLanguage).toBeNull();
    });

    it('does not let two accounts share a Telegram username', async () => {
      await registerAndSignIn(t, { telegramUsername: 'taken_name' });
      const { agent } = await registerAndSignIn(t, { telegramUsername: '' });
      const res = await agent.patch('/api/v1/profile').send({ telegramUsername: 'taken_name' }).expect(409);
      expect(res.body.fieldErrors.telegramUsername).toBeDefined();
    });
  });

  describe('sensitive changes require the current password', () => {
    it('changes email after confirming the password', async () => {
      const { agent, payload } = await registerAndSignIn(t);
      const bad = await agent.patch('/api/v1/profile/email').send({ newEmail: 'new@example.com', currentPassword: 'Wrong-pass-123' }).expect(401);
      expect(bad.body.fieldErrors.currentPassword).toBeDefined();
      const ok = await agent.patch('/api/v1/profile/email').send({ newEmail: 'New@Example.com', currentPassword: payload.password }).expect(200);
      expect(ok.body.user.email).toBe('new@example.com');
      expect(ok.body.user.emailVerified).toBe(false);
      // can now sign in with the new address
      await t.agent().post('/api/v1/auth/login').send({ identifier: 'new@example.com', password: payload.password }).expect(200);
      const n = await agent.get('/api/v1/notifications').expect(200);
      expect(n.body.items.some((i: any) => i.type === 'SECURITY' && /email/i.test(i.title))).toBe(true);
    });

    it('refuses an email that belongs to someone else', async () => {
      const other = await registerAndSignIn(t);
      const { agent, payload } = await registerAndSignIn(t);
      const res = await agent.patch('/api/v1/profile/email').send({ newEmail: other.payload.email, currentPassword: payload.password }).expect(409);
      expect(res.body.fieldErrors.newEmail).toBeDefined();
    });

    it('changes the phone number and normalises it', async () => {
      const { agent, payload } = await registerAndSignIn(t);
      const res = await agent.patch('/api/v1/profile/phone').send({ newPhone: '0922 333 444', currentPassword: payload.password }).expect(200);
      expect(res.body.user.phone).toBe('+251922333444');
      await agent.patch('/api/v1/profile/phone').send({ newPhone: 'abc', currentPassword: payload.password }).expect(400);
    });

    it('changes the password, signs out other devices and keeps this one', async () => {
      const { agent, payload } = await registerAndSignIn(t);
      const other = t.agent();
      await other.post('/api/v1/auth/login').send({ identifier: payload.email, password: payload.password }).expect(200);
      await other.get('/api/v1/auth/me').expect(200);

      await agent.post('/api/v1/profile/password').send({ currentPassword: 'Wrong-pass-123', newPassword: 'Another-pass-99', confirmPassword: 'Another-pass-99' }).expect(401);
      await agent.post('/api/v1/profile/password').send({ currentPassword: payload.password, newPassword: payload.password, confirmPassword: payload.password }).expect(400);
      await agent.post('/api/v1/profile/password').send({ currentPassword: payload.password, newPassword: 'Another-pass-99', confirmPassword: 'Mismatch-pass-99' }).expect(400);
      const ok = await agent.post('/api/v1/profile/password').send({ currentPassword: payload.password, newPassword: 'Another-pass-99', confirmPassword: 'Another-pass-99' }).expect(200);
      expect(ok.body.otherSessionsSignedOut).toBe(1);

      await agent.get('/api/v1/auth/me').expect(200); // this device stays signed in
      await other.get('/api/v1/auth/me').expect(401); // the other one does not
      await t.agent().post('/api/v1/auth/login').send({ identifier: payload.email, password: payload.password }).expect(401);
      await t.agent().post('/api/v1/auth/login').send({ identifier: payload.email, password: 'Another-pass-99' }).expect(200);
    });
  });

  describe('profile picture', () => {
    it('uploads, serves privately, replaces and removes an avatar', async () => {
      const { agent } = await registerAndSignIn(t);
      await agent.get('/api/v1/profile/avatar').expect(404);
      const up = await agent.post('/api/v1/profile/avatar').attach('avatar', PNG, { filename: 'me.png', contentType: 'image/png' }).expect(201);
      expect(up.body.user.avatarUrl).toMatch(/^\/api\/v1\/profile\/avatar\?v=\d+$/);

      const img = await agent.get('/api/v1/profile/avatar').expect(200);
      expect(img.headers['content-type']).toBe('image/png');
      expect(img.headers['x-content-type-options']).toBe('nosniff');
      expect(Buffer.from(img.body).equals(PNG)).toBe(true);

      await t.agent().get('/api/v1/profile/avatar').expect(401); // private

      const before = await t.prisma.userProfile.findFirstOrThrow();
      await agent.post('/api/v1/profile/avatar').attach('avatar', PNG, { filename: 'again.png', contentType: 'image/png' }).expect(201);
      const after = await t.prisma.userProfile.findFirstOrThrow();
      expect(after.avatarFile).not.toBe(before.avatarFile);

      const del = await agent.delete('/api/v1/profile/avatar').expect(200);
      expect(del.body.user.avatarUrl).toBeNull();
      await agent.get('/api/v1/profile/avatar').expect(404);
    });

    it('rejects non-images even when disguised as .png with an image content type', async () => {
      const { agent } = await registerAndSignIn(t);
      const res = await agent.post('/api/v1/profile/avatar')
        .attach('avatar', Buffer.from('<?php echo "pwned"; ?>'), { filename: 'evil.png', contentType: 'image/png' }).expect(400);
      expect(res.body.code).toBe('INVALID_IMAGE');
      await agent.post('/api/v1/profile/avatar')
        .attach('avatar', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'), { filename: 'x.svg', contentType: 'image/svg+xml' }).expect(400);
    });

    it('rejects files over the size limit and requests without a file', async () => {
      const { agent } = await registerAndSignIn(t);
      const big = Buffer.concat([PNG, Buffer.alloc(2 * 1024 * 1024 + 10)]);
      await agent.post('/api/v1/profile/avatar').attach('avatar', big, { filename: 'big.png', contentType: 'image/png' }).expect(413);
      await agent.post('/api/v1/profile/avatar').expect(400);
    });

    it('ignores hostile filenames (stored name is server-generated)', async () => {
      const { agent } = await registerAndSignIn(t);
      await agent.post('/api/v1/profile/avatar').attach('avatar', PNG, { filename: '../../../etc/passwd.png', contentType: 'image/png' }).expect(201);
      const row = await t.prisma.userProfile.findFirstOrThrow();
      expect(row.avatarFile).toMatch(/^[0-9a-f-]{36}\.png$/);
    });
  });

  describe('sessions', () => {
    it('lists active sessions and marks the current one', async () => {
      const { agent, payload } = await registerAndSignIn(t);
      await t.agent().post('/api/v1/auth/login').set('User-Agent', 'Mozilla/5.0 (Windows NT 10.0) Chrome/120.0 Safari/537.36')
        .send({ identifier: payload.email, password: payload.password }).expect(200);
      const res = await agent.get('/api/v1/sessions').expect(200);
      expect(res.body).toHaveLength(2);
      expect(res.body.filter((s: any) => s.current)).toHaveLength(1);
      expect(res.body.some((s: any) => s.deviceLabel === 'Chrome on Windows')).toBe(true);
      expect(JSON.stringify(res.body)).not.toMatch(/token/i);
    });

    it('revokes a single other session', async () => {
      const { agent, payload } = await registerAndSignIn(t);
      const other = t.agent();
      await other.post('/api/v1/auth/login').send({ identifier: payload.email, password: payload.password }).expect(200);
      const list = await agent.get('/api/v1/sessions').expect(200);
      const target = list.body.find((s: any) => !s.current);
      await agent.delete(`/api/v1/sessions/${target.id}`).expect(200);
      await other.get('/api/v1/auth/me').expect(401);
      await agent.get('/api/v1/auth/me').expect(200);
      await agent.delete(`/api/v1/sessions/${target.id}`).expect(404);
    });

    it('signs out all other sessions', async () => {
      const { agent, payload } = await registerAndSignIn(t);
      const a = t.agent(); const b = t.agent();
      await a.post('/api/v1/auth/login').send({ identifier: payload.email, password: payload.password }).expect(200);
      await b.post('/api/v1/auth/login').send({ identifier: payload.email, password: payload.password }).expect(200);
      const res = await agent.post('/api/v1/sessions/revoke-others').expect(200);
      expect(res.body.revoked).toBe(2);
      await a.get('/api/v1/auth/me').expect(401);
      await b.get('/api/v1/auth/me').expect(401);
      await agent.get('/api/v1/auth/me').expect(200);
    });

    it("cannot revoke another user's session", async () => {
      const victim = await registerAndSignIn(t);
      const { agent } = await registerAndSignIn(t);
      const victimSession = await t.prisma.session.findFirstOrThrow({ where: { userId: victim.user.id } });
      await agent.delete(`/api/v1/sessions/${victimSession.id}`).expect(404);
      await victim.agent.get('/api/v1/auth/me').expect(200);
    });
  });

  describe('notifications & activity', () => {
    it('lists, marks one read and marks all read', async () => {
      const { agent, user } = await registerAndSignIn(t);
      await t.prisma.notification.createMany({ data: [
        { userId: user.id, title: 'One', body: 'b1' }, { userId: user.id, title: 'Two', body: 'b2' },
      ] });
      let res = await agent.get('/api/v1/notifications').expect(200);
      expect(res.body.unreadCount).toBe(3);
      await agent.post(`/api/v1/notifications/${res.body.items[0].id}/read`).expect(200);
      res = await agent.get('/api/v1/notifications').expect(200);
      expect(res.body.unreadCount).toBe(2);
      await agent.post('/api/v1/notifications/read-all').expect(200);
      res = await agent.get('/api/v1/notifications').expect(200);
      expect(res.body.unreadCount).toBe(0);
    });

    it("cannot read another user's notification", async () => {
      const a = await registerAndSignIn(t);
      const b = await registerAndSignIn(t);
      const n = await t.prisma.notification.findFirstOrThrow({ where: { userId: a.user.id } });
      await b.agent.post(`/api/v1/notifications/${n.id}/read`).expect(404);
      await b.agent.post('/api/v1/notifications/not-a-uuid/read').expect(400);
      const mine = await a.agent.get('/api/v1/notifications').expect(200);
      expect(mine.body.unreadCount).toBe(1);
    });

    it('only shows my own activity, newest first, with pagination limits', async () => {
      const a = await registerAndSignIn(t);
      await registerAndSignIn(t);
      await a.agent.patch('/api/v1/profile').send({ fullName: 'Renamed Person' }).expect(200);
      const res = await a.agent.get('/api/v1/activity?limit=50').expect(200);
      expect(res.body.items.map((i: any) => i.action)).toEqual(['PROFILE_UPDATED', 'REGISTERED']);
      await a.agent.get('/api/v1/activity?limit=500').expect(400);
    });
  });

  it('keeps accounts isolated: user B never sees user A data', async () => {
    const a = await registerAndSignIn(t, newUserPayload());
    const b = await registerAndSignIn(t);
    const pa = await a.agent.get('/api/v1/profile').expect(200);
    const pb = await b.agent.get('/api/v1/profile').expect(200);
    expect(pa.body.user.id).not.toBe(pb.body.user.id);
  });
});
