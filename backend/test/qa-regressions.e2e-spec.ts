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
});
