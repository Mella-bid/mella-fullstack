import { createStaff, createTestApp, registerAndSignIn, resetDb, TestApp } from './helpers';

/** The site-wide announcement banner: managed with announcements.manage, read by everyone. */
describe('Announcements (e2e)', () => {
  let t: TestApp;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => { await resetDb(t.prisma); });

  const active = async () => (await t.agent().get('/api/v1/announcements').expect(200)).body as { id: string; type: string; message: string; version: string }[];

  it('shows only published, unexpired notices, most severe first, and records every change', async () => {
    const admin = await createStaff(t, { role: 'ADMIN' });
    const draft = await admin.agent.post('/api/v1/admin/announcements').send({ type: 'INFO', message: 'Scheduled maintenance will take place tonight.' }).expect(201);
    expect(draft.body.status).toBe('DRAFT');
    expect(await active()).toEqual([]);

    const live = await admin.agent.post('/api/v1/admin/announcements').send({ type: 'EMERGENCY', message: 'Some payment services are temporarily unavailable.', publish: true }).expect(201);
    expect(live.body.status).toBe('LIVE');
    await admin.agent.post(`/api/v1/admin/announcements/${draft.body.id}/publish`).expect(200);
    expect((await active()).map((a) => a.type)).toEqual(['EMERGENCY', 'INFO']);

    // Editing changes the version, so people who dismissed the old wording see the new one.
    const before = (await active()).find((a) => a.id === live.body.id)!.version;
    await new Promise((r) => setTimeout(r, 5));
    await admin.agent.patch(`/api/v1/admin/announcements/${live.body.id}`).send({ message: 'All services are now operating normally.', type: 'SUCCESS', messageAm: '' }).expect(200);
    const edited = (await active()).find((a) => a.id === live.body.id)!;
    expect(edited.message).toBe('All services are now operating normally.');
    expect(edited.version).not.toBe(before);

    await admin.agent.post(`/api/v1/admin/announcements/${draft.body.id}/unpublish`).expect(200);
    await admin.agent.delete(`/api/v1/admin/announcements/${live.body.id}`).expect(200);
    expect(await active()).toEqual([]);

    expect((await t.prisma.auditLog.findMany({ where: { entityType: 'Announcement' }, orderBy: { createdAt: 'asc' } })).map((l) => l.action))
      .toEqual(['announcement.created', 'announcement.published', 'announcement.published', 'announcement.updated', 'announcement.unpublished', 'announcement.deleted']);
  });

  it('hides a notice once its end time passes and refuses end times in the past', async () => {
    const admin = await createStaff(t, { role: 'ADMIN' });
    const past = new Date(Date.now() - 60_000).toISOString();
    const bad = await admin.agent.post('/api/v1/admin/announcements').send({ type: 'WARNING', message: 'High traffic right now.', expiresAt: past }).expect(400);
    expect(bad.body.fieldErrors.expiresAt).toBeDefined();

    const a = await admin.agent.post('/api/v1/admin/announcements')
      .send({ type: 'WARNING', message: 'High traffic right now.', publish: true, expiresAt: new Date(Date.now() + 60_000).toISOString() }).expect(201);
    expect((await active()).map((x) => x.id)).toEqual([a.body.id]);

    await t.prisma.announcement.update({ where: { id: a.body.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    await admin.agent.post(`/api/v1/admin/announcements/${a.body.id}/unpublish`).expect(200); // clears the short cache
    expect(await active()).toEqual([]);
    const list = await admin.agent.get('/api/v1/admin/announcements').expect(200);
    expect(list.body[0].status).toBe('DRAFT');
    expect((await admin.agent.post(`/api/v1/admin/announcements/${a.body.id}/publish`).expect(400)).body.code).toBe('ANNOUNCEMENT_EXPIRED');
  });

  it('lets only people with announcements.manage change notices', async () => {
    const support = await createStaff(t, { permissions: ['disputes.read'] });
    await support.agent.get('/api/v1/admin/announcements').expect(403);
    await support.agent.post('/api/v1/admin/announcements').send({ type: 'INFO', message: 'Hello everyone.' }).expect(403);
    const customer = await registerAndSignIn(t);
    await customer.agent.post('/api/v1/admin/announcements').send({ type: 'INFO', message: 'Hello everyone.' }).expect(403);

    const granted = await createStaff(t, { permissions: ['announcements.manage'] });
    await granted.agent.post('/api/v1/admin/announcements').send({ type: 'INFO', message: 'Hello everyone.', publish: true }).expect(201);
    expect((await customer.agent.get('/api/v1/announcements').expect(200)).body).toHaveLength(1);
  });

  it('validates the message and type', async () => {
    const admin = await createStaff(t, { role: 'ADMIN' });
    const res = await admin.agent.post('/api/v1/admin/announcements').send({ type: 'LOUD', message: 'Hi' }).expect(400);
    expect(Object.keys(res.body.fieldErrors).sort()).toEqual(['message', 'type']);
  });
});
