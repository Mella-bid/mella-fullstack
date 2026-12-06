import { auctionPayload, createStaff, createTestApp, PNG, registerAndSignIn, resetDb, telebirrRef, TestApp } from './helpers';

type Agent = ReturnType<TestApp['agent']>;

/** Regressions for the issues found in the December 2026 pre-launch QA review (docs/qa/qa-report-2026-12.md). */
describe('Pre-launch QA regressions (e2e)', () => {
  let t: TestApp;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => { await resetDb(t.prisma); });

  async function publishedAuction(manager: Agent, overrides: Record<string, unknown> = {}) {
    const created = await manager.post('/api/v1/admin/auctions').send(auctionPayload(overrides)).expect(201);
    await manager.post(`/api/v1/admin/auctions/${created.body.id}/images`).attach('images', PNG, 'photo.png').expect(201);
    await manager.post(`/api/v1/admin/auctions/${created.body.id}/publish`).expect(200);
    return created.body.id as string;
  }

  async function team() {
    const [manager, verifier] = await Promise.all([
      createStaff(t, { departments: [{ key: 'AUCTIONS' }], name: 'Auction Manager' }),
      createStaff(t, { departments: [{ key: 'FINANCE' }], name: 'Verifier' }),
    ]);
    return { manager, verifier };
  }

  async function payFee(c: Awaited<ReturnType<typeof registerAndSignIn>>, auctionId: string) {
    const reg = await c.agent.post(`/api/v1/auctions/${auctionId}/register`).expect(201);
    const reference = telebirrRef();
    const pay = await c.agent.post('/api/v1/me/payments').send({ category: 'REGISTRATION_FEE', registrationId: reg.body.id, reference, senderPhone: c.payload.phone, amount: 250, transactionDate: new Date().toISOString() }).expect(201);
    return { registrationId: reg.body.id as string, paymentId: pay.body.id as string, reference };
  }

  async function verify(verifier: Agent, paymentId: string) {
    await verifier.post(`/api/v1/admin/payments/${paymentId}/claim`).expect(200);
    return verifier.post(`/api/v1/admin/payments/${paymentId}/approve`).send({ referenceConfirmed: true, amountConfirmed: true, senderConfirmed: true, note: 'Seen in statement' });
  }

  async function goLive(manager: Agent, auctionId: string) {
    await t.prisma.auction.update({ where: { id: auctionId }, data: { startsAt: new Date(Date.now() - 60_000) } });
    await manager.post(`/api/v1/admin/auctions/${auctionId}/open`).expect(200);
  }

  it('H-1: an open refund of the fee blocks bidding, and a fee used to bid cannot be refunded', async () => {
    const s = await team();
    const auctionId = await publishedAuction(s.manager.agent);
    const c = await registerAndSignIn(t);
    const fee = await payFee(c, auctionId);
    await verify(s.verifier.agent, fee.paymentId).then((r) => expect(r.status).toBe(200));

    await c.agent.post('/api/v1/me/refunds').send({ paymentId: fee.paymentId, originalReference: fee.reference, customerPhone: c.payload.phone, destinationPhone: c.payload.phone, reason: 'Changed my mind before bidding' }).expect(201);
    await goLive(s.manager.agent, auctionId);
    const bid = await c.agent.post(`/api/v1/auctions/${auctionId}/bids`).send({ amount: 3000 }).expect(403);
    expect(bid.body.code).toBe('REFUND_OPEN');

    // Even if a bid slipped in (e.g. a race with the refund request), the refund cannot be approved.
    const other = await registerAndSignIn(t);
    const fee2 = await payFee(other, auctionId);
    await verify(s.verifier.agent, fee2.paymentId).then((r) => expect(r.status).toBe(200));
    const placed = await other.agent.post(`/api/v1/auctions/${auctionId}/bids`).send({ amount: 3000 }).expect(201);
    const payment = await t.prisma.payment.findUniqueOrThrow({ where: { id: fee2.paymentId } });
    const refund = await t.prisma.refund.create({
      data: { paymentId: payment.id, userId: payment.userId, origin: 'CUSTOMER', reason: 'race', originalReference: payment.reference, originalAmount: payment.submittedAmount, requestedAmount: payment.submittedAmount, customerPhone: payment.senderPhone, destinationPhone: payment.senderPhone, requestedById: payment.userId, status: 'UNDER_REVIEW', reviewedAt: new Date() },
    });
    const approver = await createStaff(t, { departments: [{ key: 'REFUNDS' }], permissions: ['refunds.approve'], name: 'Approver' });
    const denied = await approver.agent.post(`/api/v1/admin/refunds/${refund.id}/approve`).send({ approvedAmount: 250, note: 'Approved per policy' }).expect(400);
    expect(denied.body.code).toBe('HAS_BIDS');
    expect(placed.body.amount).toBe('3000');
  });

  it('H-2: a fee verified after bidding ended opens a refund instead of approving the bidder', async () => {
    const s = await team();
    const auctionId = await publishedAuction(s.manager.agent);
    const early = await registerAndSignIn(t);
    const earlyFee = await payFee(early, auctionId);
    await verify(s.verifier.agent, earlyFee.paymentId);
    const late = await registerAndSignIn(t);
    const lateFee = await payFee(late, auctionId);
    await goLive(s.manager.agent, auctionId);
    await s.manager.agent.post(`/api/v1/admin/auctions/${auctionId}/close`).send({ reason: 'Closing for the test' }).expect(200);

    await verify(s.verifier.agent, lateFee.paymentId).then((r) => expect(r.status).toBe(200));
    const reg = await t.prisma.auctionRegistration.findUniqueOrThrow({ where: { id: lateFee.registrationId } });
    expect(reg.status).not.toBe('APPROVED');
    const refunds = await t.prisma.refund.findMany({ where: { paymentId: lateFee.paymentId } });
    expect(refunds).toHaveLength(1);
    const notes = await t.prisma.notification.findMany({ where: { userId: late.user.id, type: 'PAYMENT' }, orderBy: { createdAt: 'desc' }, take: 1 });
    expect(notes[0].messageKey).toBe('payment.verifiedEnded');
  });

  it('H-3: a lot past its closing time is not listed as open and takes no fees', async () => {
    const s = await team();
    const auctionId = await publishedAuction(s.manager.agent, { registrationGoal: 5 });
    const c = await registerAndSignIn(t);
    const reg = await c.agent.post(`/api/v1/auctions/${auctionId}/register`).expect(201);
    // The goal was never met and the closing time passed: the lot stays PUBLISHED.
    await t.prisma.auction.update({ where: { id: auctionId }, data: { startsAt: new Date(Date.now() - 3 * 3_600_000), endsAt: new Date(Date.now() - 3_600_000) } });

    for (const phase of ['active', 'upcoming', 'all']) {
      const list = await t.agent().get(`/api/v1/auctions?phase=${phase}`).expect(200);
      expect(list.body.items.map((a: { id: string }) => a.id)).not.toContain(auctionId);
      const sorted = await t.agent().get(`/api/v1/auctions?phase=${phase}&sort=recommended`).expect(200);
      expect(sorted.body.items.map((a: { id: string }) => a.id)).not.toContain(auctionId);
    }
    const pay = await c.agent.post('/api/v1/me/payments').send({ category: 'REGISTRATION_FEE', registrationId: reg.body.id, reference: telebirrRef(), senderPhone: c.payload.phone, amount: 250, transactionDate: new Date().toISOString() }).expect(400);
    expect(pay.body.code).toBe('INVALID_STATE');
  });

  it('M-1: an unknown status filter is a 400, not a server error', async () => {
    const admin = await createStaff(t, { role: 'SUPER_ADMIN', name: 'Super Admin' });
    for (const path of ['auctions', 'payments', 'registrations', 'refunds', 'disputes', 'customers', 'approvals', 'staff']) {
      const res = await admin.agent.get(`/api/v1/admin/${path}?status=BOGUS`);
      expect({ path, status: res.status }).toEqual({ path, status: 400 });
      expect(res.body.code).toBe('VALIDATION_FAILED');
    }
    await admin.agent.get('/api/v1/admin/auctions?status=LIVE').expect(200);
  });

  it('M-2: withdrawing and paying at the same moment never leave a withdrawn registration with a live payment', async () => {
    const s = await team();
    const auctionId = await publishedAuction(s.manager.agent);
    for (let i = 0; i < 3; i++) {
      const c = await registerAndSignIn(t);
      const reg = await c.agent.post(`/api/v1/auctions/${auctionId}/register`).expect(201);
      await Promise.all([
        c.agent.post(`/api/v1/auctions/${auctionId}/withdraw`),
        c.agent.post('/api/v1/me/payments').send({ category: 'REGISTRATION_FEE', registrationId: reg.body.id, reference: telebirrRef(), senderPhone: c.payload.phone, amount: 250, transactionDate: new Date().toISOString() }),
      ]);
      const r = await t.prisma.auctionRegistration.findUniqueOrThrow({ where: { id: reg.body.id }, include: { payments: true } });
      expect(r.status === 'WITHDRAWN' && r.payments.length > 0).toBe(false);
    }
  });

  it('M-3: lots past their closing time without reaching the goal are listed for staff to cancel', async () => {
    const s = await team();
    const admin = await createStaff(t, { role: 'SUPER_ADMIN', name: 'Super Admin' });
    const auctionId = await publishedAuction(s.manager.agent, { registrationGoal: 5 });
    const c = await registerAndSignIn(t);
    await payFee(c, auctionId);
    await t.prisma.auction.update({ where: { id: auctionId }, data: { startsAt: new Date(Date.now() - 3 * 3_600_000), endsAt: new Date(Date.now() - 3_600_000) } });

    const d = await admin.agent.get('/api/v1/admin/dashboard').expect(200);
    expect(d.body.auctions.missedGoal).toEqual([expect.objectContaining({ id: auctionId, payments: 1 })]);
    expect(d.body.auctions.goalAtRisk.map((a: { id: string }) => a.id)).not.toContain(auctionId);
    expect(d.body.auctions.upcoming).toBe(0);
  });

  it('M-4: dates are locked once a customer has paid, but saving them unchanged still works', async () => {
    const s = await team();
    const auctionId = await publishedAuction(s.manager.agent);
    const later = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString();
    // Before anyone paid, the schedule can still move.
    await s.manager.agent.patch(`/api/v1/admin/auctions/${auctionId}`).send({ startsAt: later(2), endsAt: later(5) }).expect(200);

    const c = await registerAndSignIn(t);
    await payFee(c, auctionId);
    const res = await s.manager.agent.patch(`/api/v1/admin/auctions/${auctionId}`).send({ endsAt: later(8) }).expect(400);
    expect(res.body.code).toBe('TERMS_LOCKED');
    expect(res.body.fieldErrors.endsAt).toBeDefined();

    // The admin form sends every field back: unchanged dates and new text are fine.
    const a = await s.manager.agent.get(`/api/v1/admin/auctions/${auctionId}`).expect(200);
    expect(a.body.paymentCount).toBe(1);
    await s.manager.agent.patch(`/api/v1/admin/auctions/${auctionId}`).send({ title: 'Espresso machine (serviced)', startsAt: a.body.startsAt, endsAt: a.body.endsAt }).expect(200);
  });

  it('M-5: suspending a customer voids their bids in unfinished auctions and recomputes the leader', async () => {
    const s = await team();
    const admin = await createStaff(t, { role: 'SUPER_ADMIN', name: 'Super Admin' });
    const auctionId = await publishedAuction(s.manager.agent);
    const a = await registerAndSignIn(t);
    const b = await registerAndSignIn(t);
    for (const c of [a, b]) {
      const fee = await payFee(c, auctionId);
      await verify(s.verifier.agent, fee.paymentId).then((r) => expect(r.status).toBe(200));
    }
    await goLive(s.manager.agent, auctionId);
    await a.agent.post(`/api/v1/auctions/${auctionId}/bids`).send({ amount: 3000 }).expect(201);
    await b.agent.post(`/api/v1/auctions/${auctionId}/bids`).send({ amount: 3100 }).expect(201);
    await a.agent.post(`/api/v1/auctions/${auctionId}/bids`).send({ amount: 3200 }).expect(201);

    const res = await admin.agent.patch(`/api/v1/admin/customers/${a.user.id}/status`).send({ status: 'SUSPENDED', reason: 'Fraudulent payment details' }).expect(200);
    expect(res.body.bidsVoided).toBe(2);
    const auction = await t.prisma.auction.findUniqueOrThrow({ where: { id: auctionId } });
    expect(auction.currentBidAmount?.toString()).toBe('3100');
    expect(await t.prisma.bidVoid.count({ where: { bid: { userId: a.user.id } } })).toBe(2);

    await s.manager.agent.post(`/api/v1/admin/auctions/${auctionId}/close`).send({ reason: 'Closing for the test' }).expect(200);
    const fin = await admin.agent.post(`/api/v1/admin/auctions/${auctionId}/finalize`);
    if (fin.status === 403) {
      // The super admin may not hold auctions.results: finalise as the auction manager instead.
      await s.manager.agent.post(`/api/v1/admin/auctions/${auctionId}/finalize`).expect(200);
    } else expect(fin.status).toBe(200);
    const done = await t.prisma.auction.findUniqueOrThrow({ where: { id: auctionId } });
    expect(done.winnerId).toBe(b.user.id);
  });

  it('L-5: the approvals badge has its own light count endpoint', async () => {
    const admin = await createStaff(t, { role: 'SUPER_ADMIN', name: 'Super Admin' });
    const res = await admin.agent.get('/api/v1/admin/approvals/pending-count').expect(200);
    expect(res.body).toEqual({ count: expect.any(Number) });
  });

  it('L-6: a refund outside your queue cannot be opened by id', async () => {
    const s = await team();
    const auctionId = await publishedAuction(s.manager.agent);
    const c = await registerAndSignIn(t);
    const fee = await payFee(c, auctionId);
    await verify(s.verifier.agent, fee.paymentId).then((r) => expect(r.status).toBe(200));
    const payment = await t.prisma.payment.findUniqueOrThrow({ where: { id: fee.paymentId } });
    const refund = await t.prisma.refund.create({
      data: { paymentId: payment.id, userId: payment.userId, origin: 'CUSTOMER', reason: 'queue test', originalReference: payment.reference, originalAmount: payment.submittedAmount, requestedAmount: payment.submittedAmount, customerPhone: payment.senderPhone, destinationPhone: payment.senderPhone, requestedById: payment.userId, status: 'APPROVED', approvedAt: new Date(), approvedAmount: payment.submittedAmount },
    });
    const reader = await createStaff(t, { permissions: ['refunds.read'], name: 'Reader' });
    await reader.agent.get(`/api/v1/admin/refunds/${refund.id}`).expect(404);
    const processor = await createStaff(t, { permissions: ['refunds.read', 'refunds.process'], name: 'Processor' });
    await processor.agent.get(`/api/v1/admin/refunds/${refund.id}`).expect(200);
  });

  it('L-8: a bid amount must be a JSON number, not a numeric string', async () => {
    const s = await team();
    const auctionId = await publishedAuction(s.manager.agent);
    const c = await registerAndSignIn(t);
    const fee = await payFee(c, auctionId);
    await verify(s.verifier.agent, fee.paymentId).then((r) => expect(r.status).toBe(200));
    await goLive(s.manager.agent, auctionId);
    for (const amount of ['1e3', '3000']) {
      const res = await c.agent.post(`/api/v1/auctions/${auctionId}/bids`).send({ amount }).expect(400);
      expect(res.body.code).toBe('VALIDATION_FAILED');
    }
    await c.agent.post(`/api/v1/auctions/${auctionId}/bids`).send({ amount: 3000 }).expect(201);
  });

  it('L-11: approved registrants who never bid get no outcome at finalise', async () => {
    const s = await team();
    const auctionId = await publishedAuction(s.manager.agent);
    const [winner, loser, idle] = [await registerAndSignIn(t), await registerAndSignIn(t), await registerAndSignIn(t)];
    for (const c of [winner, loser, idle]) {
      const fee = await payFee(c, auctionId);
      await verify(s.verifier.agent, fee.paymentId).then((r) => expect(r.status).toBe(200));
    }
    await goLive(s.manager.agent, auctionId);
    await loser.agent.post(`/api/v1/auctions/${auctionId}/bids`).send({ amount: 3000 }).expect(201);
    await winner.agent.post(`/api/v1/auctions/${auctionId}/bids`).send({ amount: 3100 }).expect(201);
    await s.manager.agent.post(`/api/v1/admin/auctions/${auctionId}/close`).send({ reason: 'Closing for the test' }).expect(200);
    const before = new Date();
    await s.manager.agent.post(`/api/v1/admin/auctions/${auctionId}/finalize`).expect(200);
    const outcome = async (userId: string) => (await t.prisma.auctionRegistration.findUniqueOrThrow({ where: { auctionId_userId: { auctionId, userId } } })).outcome;
    expect(await outcome(winner.user.id)).toBe('WON');
    expect(await outcome(loser.user.id)).toBe('LOST');
    expect(await outcome(idle.user.id)).toBeNull();
    expect(await t.prisma.notification.count({ where: { userId: idle.user.id, createdAt: { gte: before } } })).toBe(0);
  });
});
