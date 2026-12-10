import { AuctionSchedulerService } from '../src/auctions/scheduler.service';
import { auctionPayload, createStaff, createTestApp, PNG, registerAndSignIn, resetDb, strictMode, telebirrRef, TestApp } from './helpers';

type Agent = ReturnType<TestApp['agent']>;

/**
 * End-to-end money and bidding flows: registration fees through manual Telebirr verification,
 * eligibility, bidding, results, cancellation refunds and four-eyes approvals.
 */
describe('Financial workflows (e2e)', () => {
  let t: TestApp;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => { await resetDb(t.prisma); });

  /** A published auction with one photo. */
  async function publishedAuction(manager: Agent, overrides: Record<string, unknown> = {}) {
    const created = await manager.post('/api/v1/admin/auctions').send(auctionPayload(overrides)).expect(201);
    await manager.post(`/api/v1/admin/auctions/${created.body.id}/images`).attach('images', PNG, 'photo.png').expect(201);
    await manager.post(`/api/v1/admin/auctions/${created.body.id}/publish`).expect(200);
    return created.body.id as string;
  }

  async function team() {
    const [superAdmin, manager, verifierA, verifierB, registrar] = await Promise.all([
      createStaff(t, { role: 'SUPER_ADMIN', name: 'Super Admin' }),
      createStaff(t, { departments: [{ key: 'AUCTIONS' }], name: 'Auction Manager' }),
      createStaff(t, { departments: [{ key: 'FINANCE' }], name: 'Verifier A' }),
      createStaff(t, { departments: [{ key: 'FINANCE' }], name: 'Verifier B' }),
      createStaff(t, { departments: [{ key: 'REGISTRATION' }], name: 'Registrar' }),
    ]);
    return { superAdmin, manager, verifierA, verifierB, registrar };
  }

  /** Registers a customer and takes them through a verified, approved registration. */
  async function approvedBidder(s: Awaited<ReturnType<typeof team>>, auctionId: string) {
    const c = await registerAndSignIn(t);
    const reg = await c.agent.post(`/api/v1/auctions/${auctionId}/register`).expect(201);
    const pay = await c.agent.post('/api/v1/me/payments').send({ category: 'REGISTRATION_FEE', registrationId: reg.body.id, reference: telebirrRef(), senderPhone: c.payload.phone, amount: 250, transactionDate: new Date().toISOString() }).expect(201);
    await s.verifierA.agent.post(`/api/v1/admin/payments/${pay.body.id}/claim`).expect(200);
    await s.verifierA.agent.post(`/api/v1/admin/payments/${pay.body.id}/approve`).send({ referenceConfirmed: true, amountConfirmed: true, senderConfirmed: true, note: 'Seen in statement' }).expect(200);
    // A verified fee approves the bidder automatically (no separate eligibility step).
    return { ...c, registrationId: reg.body.id as string, paymentId: pay.body.id as string };
  }

  async function goLive(manager: Agent, auctionId: string) {
    await t.prisma.auction.update({ where: { id: auctionId }, data: { startsAt: new Date(Date.now() - 60_000) } });
    await manager.post(`/api/v1/admin/auctions/${auctionId}/open`).expect(200);
  }

  it('approves the bidder as soon as a person verifies the fee — never on submission alone', async () => {
    const s = await team();
    const auctionId = await publishedAuction(s.manager.agent);
    const customer = await registerAndSignIn(t);

    const instructions = await customer.agent.get('/api/v1/payments/instructions').expect(200);
    expect(instructions.body.steps.length).toBeGreaterThan(0);

    const reg = await customer.agent.post(`/api/v1/auctions/${auctionId}/register`).expect(201);
    expect(reg.body.status).toBe('PENDING_PAYMENT');
    await customer.agent.post(`/api/v1/auctions/${auctionId}/register`).expect(409);

    const ref = 'chk-1a2b 3c4d';
    const pay = await customer.agent.post('/api/v1/me/payments').send({
      category: 'REGISTRATION_FEE', registrationId: reg.body.id, reference: ref, senderPhone: '0911222333', amount: 250, transactionDate: new Date().toISOString(),
    }).expect(201);
    expect(pay.body).toMatchObject({ status: 'PENDING_VERIFICATION', reference: 'CHK1A2B3C4D', expectedAmount: '250', submittedAmount: '250' });
    expect(pay.body.riskFlags).toBeUndefined(); // internal risk flags are never shown to customers

    // Submitting a number proves nothing: the registration is still unpaid and bidding is closed.
    expect((await t.prisma.auctionRegistration.findUniqueOrThrow({ where: { id: reg.body.id } })).status).toBe('PENDING_PAYMENT');

    // The same Telebirr reference can never be claimed twice, however it is typed.
    await customer.agent.post('/api/v1/me/payments').send({ category: 'REGISTRATION_FEE', registrationId: reg.body.id, reference: telebirrRef(), senderPhone: '0911222333', amount: 250, transactionDate: new Date().toISOString() }).expect(409);
    const other = await registerAndSignIn(t);
    const otherReg = await other.agent.post(`/api/v1/auctions/${auctionId}/register`).expect(201);
    const dup = await other.agent.post('/api/v1/me/payments').send({ category: 'REGISTRATION_FEE', registrationId: otherReg.body.id, reference: 'CHK1A2B3C4D', senderPhone: other.payload.phone, amount: 250, transactionDate: new Date().toISOString() }).expect(409);
    expect(dup.body.code).toBe('DUPLICATE_REFERENCE');

    // Future-dated transfers are refused outright.
    await other.agent.post('/api/v1/me/payments').send({ category: 'REGISTRATION_FEE', registrationId: otherReg.body.id, reference: telebirrRef(), senderPhone: other.payload.phone, amount: 250, transactionDate: new Date(Date.now() + 86_400_000).toISOString() }).expect(400);

    // Finance sees the payment with its risk flags (paid from a phone that is not the account phone).
    const detail = await s.verifierA.agent.get(`/api/v1/admin/payments/${pay.body.id}`).expect(200);
    expect(detail.body.riskFlags).toContain('SENDER_NOT_ACCOUNT_PHONE');

    // Only the verifier who claimed it can decide it.
    await s.verifierA.agent.post(`/api/v1/admin/payments/${pay.body.id}/approve`).send({ referenceConfirmed: true, amountConfirmed: true, senderConfirmed: true, note: 'Checked in statement' }).expect(400);
    await s.verifierA.agent.post(`/api/v1/admin/payments/${pay.body.id}/claim`).expect(200);
    expect((await s.verifierB.agent.post(`/api/v1/admin/payments/${pay.body.id}/claim`).expect(403)).body.code).toBe('ALREADY_ASSIGNED');
    await s.verifierB.agent.post(`/api/v1/admin/payments/${pay.body.id}/approve`).send({ referenceConfirmed: true, amountConfirmed: true, senderConfirmed: true, note: 'Checked in statement' }).expect(403);
    // The verifier must attest to each check.
    await s.verifierA.agent.post(`/api/v1/admin/payments/${pay.body.id}/approve`).send({ referenceConfirmed: true, amountConfirmed: false, senderConfirmed: true, note: 'Checked in statement' }).expect(400);
    // Staff-level verifiers only see unassigned work and their own.
    const queueB = await s.verifierB.agent.get('/api/v1/admin/payments').expect(200);
    expect(queueB.body.items.map((p: any) => p.id)).not.toContain(pay.body.id);

    await s.verifierA.agent.post(`/api/v1/admin/payments/${pay.body.id}/approve`).send({ referenceConfirmed: true, amountConfirmed: true, senderConfirmed: true, note: 'Matched in Telebirr statement' }).expect(200);
    const approved = await t.prisma.auctionRegistration.findUniqueOrThrow({ where: { id: reg.body.id } });
    expect(approved.status).toBe('APPROVED');
    expect(approved.eligibilityNote).toMatch(/automatically/);
    expect(await t.prisma.auditLog.count({ where: { entityId: reg.body.id, action: 'registration.auto_approved', actorId: s.verifierA.user.id } })).toBe(1);

    // History and audit trail.
    const events = await t.prisma.paymentEvent.findMany({ where: { paymentId: pay.body.id }, orderBy: { createdAt: 'asc' } });
    expect(events.map((e) => e.type)).toEqual(['SUBMITTED', 'CLAIMED', 'APPROVED']);
    expect(await t.prisma.auditLog.count({ where: { entityId: pay.body.id, action: 'payment.approved', actorId: s.verifierA.user.id } })).toBe(1);

    // Approved money facts and their history are frozen at the database level.
    await expect(t.prisma.payment.update({ where: { id: pay.body.id }, data: { submittedAmount: 1 } })).rejects.toThrow(/cannot be changed/);
    await expect(t.prisma.paymentEvent.deleteMany({ where: { paymentId: pay.body.id } })).rejects.toThrow(/append-only/);
  });

  it('keeps a manual eligibility review, with separation of duties, for lots that require it (strict mode)', async () => {
    await strictMode(t.prisma);
    const s = await team();
    const auctionId = await publishedAuction(s.manager.agent, { requireEligibilityReview: true });
    const c = await registerAndSignIn(t);
    const reg = await c.agent.post(`/api/v1/auctions/${auctionId}/register`).expect(201);
    const finReg = await createStaff(t, { departments: [{ key: 'FINANCE' }, { key: 'REGISTRATION' }] });
    const pay = await c.agent.post('/api/v1/me/payments').send({ category: 'REGISTRATION_FEE', registrationId: reg.body.id, reference: telebirrRef(), senderPhone: c.payload.phone, amount: 250, transactionDate: new Date().toISOString() }).expect(201);
    await finReg.agent.post(`/api/v1/admin/payments/${pay.body.id}/claim`).expect(200);
    await finReg.agent.post(`/api/v1/admin/payments/${pay.body.id}/approve`).send({ referenceConfirmed: true, amountConfirmed: true, senderConfirmed: true, note: 'Checked in statement' }).expect(200);
    expect((await t.prisma.auctionRegistration.findUniqueOrThrow({ where: { id: reg.body.id } })).status).toBe('PAYMENT_VERIFIED');
    // The person who verified the money cannot also grant bidding rights.
    expect((await finReg.agent.post(`/api/v1/admin/registrations/${reg.body.id}/approve`).send({}).expect(403)).body.code).toBe('SOD_SAME_PERSON');
    await s.registrar.agent.post(`/api/v1/admin/registrations/${reg.body.id}/approve`).send({ note: 'ID checked' }).expect(200);
    expect((await t.prisma.auctionRegistration.findUniqueOrThrow({ where: { id: reg.body.id } })).status).toBe('APPROVED');
    // The review switch is a registration term: it locks once people have registered.
    expect((await s.manager.agent.patch(`/api/v1/admin/auctions/${auctionId}`).send({ requireEligibilityReview: false }).expect(400)).body.code).toBe('TERMS_LOCKED');
  });

  it('approves free entry instantly and holds a suspended customer for review', async () => {
    const s = await team();
    const free = await publishedAuction(s.manager.agent, { registrationFee: 0, title: 'Free lot' });
    const c = await registerAndSignIn(t);
    expect((await c.agent.post(`/api/v1/auctions/${free}/register`).expect(201)).body.status).toBe('APPROVED');

    const paid = await publishedAuction(s.manager.agent, { title: 'Paid lot' });
    const d = await registerAndSignIn(t);
    const reg = await d.agent.post(`/api/v1/auctions/${paid}/register`).expect(201);
    const pay = await d.agent.post('/api/v1/me/payments').send({ category: 'REGISTRATION_FEE', registrationId: reg.body.id, reference: telebirrRef(), senderPhone: d.payload.phone, amount: 250, transactionDate: new Date().toISOString() }).expect(201);
    await t.prisma.user.update({ where: { id: d.user.id }, data: { status: 'SUSPENDED' } });
    await s.verifierA.agent.post(`/api/v1/admin/payments/${pay.body.id}/claim`).expect(200);
    await s.verifierA.agent.post(`/api/v1/admin/payments/${pay.body.id}/approve`).send({ referenceConfirmed: true, amountConfirmed: true, senderConfirmed: true, note: 'Checked in statement' }).expect(200);
    expect((await t.prisma.auctionRegistration.findUniqueOrThrow({ where: { id: reg.body.id } })).status).toBe('PAYMENT_VERIFIED');
  });

  it('lets the Registration team revoke an approved bidder before they bid, refunding the fee', async () => {
    const s = await team();
    const auctionId = await publishedAuction(s.manager.agent);
    const bidder = await approvedBidder(s, auctionId);
    await s.registrar.agent.post(`/api/v1/admin/registrations/${bidder.registrationId}/reject`).send({}).expect(400); // a reason is required
    await s.registrar.agent.post(`/api/v1/admin/registrations/${bidder.registrationId}/reject`).send({ note: 'Duplicate identity found' }).expect(200);
    expect((await t.prisma.auctionRegistration.findUniqueOrThrow({ where: { id: bidder.registrationId } })).status).toBe('REJECTED');
    expect(await t.prisma.refund.count({ where: { paymentId: bidder.paymentId, status: 'REQUESTED' } })).toBe(1);
    expect(await t.prisma.auditLog.count({ where: { entityId: bidder.registrationId, action: 'registration.revoked' } })).toBe(1);

    // Once someone has bid, they must be voided before they can be revoked.
    const other = await approvedBidder(s, auctionId);
    await goLive(s.manager.agent, auctionId);
    await other.agent.post(`/api/v1/auctions/${auctionId}/bids`).send({ amount: 3000 }).expect(201);
    expect((await s.registrar.agent.post(`/api/v1/admin/registrations/${other.registrationId}/reject`).send({ note: 'Too late' }).expect(400)).body.code).toBe('HAS_BIDS');
  });

  it('handles information requests and underpayments', async () => {
    const s = await team();
    const auctionId = await publishedAuction(s.manager.agent);
    const c = await registerAndSignIn(t);
    const reg = await c.agent.post(`/api/v1/auctions/${auctionId}/register`).expect(201);
    const pay = await c.agent.post('/api/v1/me/payments').send({ category: 'REGISTRATION_FEE', registrationId: reg.body.id, reference: telebirrRef(), senderPhone: c.payload.phone, amount: 200, transactionDate: new Date().toISOString() }).expect(201);
    await s.verifierA.agent.post(`/api/v1/admin/payments/${pay.body.id}/claim`).expect(200);
    expect((await s.verifierA.agent.post(`/api/v1/admin/payments/${pay.body.id}/approve`).send({ referenceConfirmed: true, amountConfirmed: true, senderConfirmed: true, note: 'Checked in statement' }).expect(400)).body.code).toBe('UNDERPAID');

    await c.agent.patch(`/api/v1/me/payments/${pay.body.id}`).send({ amount: 250, response: 'fixing' }).expect(400); // not editable yet
    await s.verifierA.agent.post(`/api/v1/admin/payments/${pay.body.id}/request-info`).send({ note: 'We received 200 ETB. Please send the balance and the second reference.' }).expect(200);
    const updated = await c.agent.patch(`/api/v1/me/payments/${pay.body.id}`).send({ amount: 250, response: 'I sent the rest from the same phone.' }).expect(200);
    expect(updated.body.status).toBe('PENDING_VERIFICATION');
    const p = await t.prisma.payment.findUniqueOrThrow({ where: { id: pay.body.id } });
    expect(p.riskFlags).toContain('RESUBMITTED');
    expect(p.assignedToId).toBe(s.verifierA.user.id);
  });

  it('runs bidding with validation, serialised concurrency, immutable history and result finalisation', async () => {
    const s = await team();
    const auctionId = await publishedAuction(s.manager.agent);
    const alice = await approvedBidder(s, auctionId);
    const bob = await approvedBidder(s, auctionId);
    const notApproved = await registerAndSignIn(t);
    await notApproved.agent.post(`/api/v1/auctions/${auctionId}/register`).expect(201);

    await alice.agent.post(`/api/v1/auctions/${auctionId}/bids`).send({ amount: 3000 }).expect(400); // not live yet
    await goLive(s.manager.agent, auctionId);

    expect((await alice.agent.post(`/api/v1/auctions/${auctionId}/bids`).send({ amount: 2999 }).expect(400)).body.code).toBe('BID_TOO_LOW');
    await alice.agent.post(`/api/v1/auctions/${auctionId}/bids`).send({ amount: 3000 }).expect(201);
    expect((await alice.agent.post(`/api/v1/auctions/${auctionId}/bids`).send({ amount: 3200 }).expect(400)).body.code).toBe('ALREADY_LEADING');
    expect((await bob.agent.post(`/api/v1/auctions/${auctionId}/bids`).send({ amount: 3050 }).expect(400)).body.code).toBe('BID_TOO_LOW');
    expect((await notApproved.agent.post(`/api/v1/auctions/${auctionId}/bids`).send({ amount: 5000 }).expect(403)).body.code).toBe('NOT_ELIGIBLE');
    expect((await bob.agent.post(`/api/v1/auctions/${auctionId}/bids`).send({ amount: 300000 }).expect(400)).body.code).toBe('BID_TOO_HIGH');

    // Two bidders racing for the same amount: exactly one wins the row lock.
    const carol = await approvedBidder(s, auctionId);
    const race = await Promise.all([
      bob.agent.post(`/api/v1/auctions/${auctionId}/bids`).send({ amount: 3100 }),
      carol.agent.post(`/api/v1/auctions/${auctionId}/bids`).send({ amount: 3100 }),
    ]);
    expect(race.map((r) => r.status).sort()).toEqual([201, 400]);

    const a = await t.prisma.auction.findUniqueOrThrow({ where: { id: auctionId } });
    expect(a.bidCount).toBe(2);
    expect(a.currentBidAmount?.toString()).toBe('3100');

    // Public history never shows who the bidders are, only a partly hidden Telegram username if they linked one.
    const pub = await t.agent().get(`/api/v1/auctions/${auctionId}/bids`).expect(200);
    expect(pub.body[0].bidder).toMatch(/^Bidder \d+$/);
    expect(JSON.stringify(pub.body)).not.toContain(alice.payload.email);
    await t.prisma.user.update({ where: { id: alice.user.id }, data: { telegramId: '900', telegramUsername: 'alice_bids' } });
    const named = await t.agent().get(`/api/v1/auctions/${auctionId}/bids`).expect(200);
    expect(named.body.map((b: { bidder: string }) => b.bidder)).toContain('@ali•••ds');
    expect(JSON.stringify(named.body)).not.toContain('alice_bids');

    // Bids are immutable.
    const first = await t.prisma.bid.findFirstOrThrow({ where: { auctionId }, orderBy: { sequence: 'asc' } });
    await expect(t.prisma.bid.update({ where: { id: first.id }, data: { amount: 1 } })).rejects.toThrow(/append-only/);
    await expect(t.prisma.bid.delete({ where: { id: first.id } })).rejects.toThrow(/append-only/);

    // Close (scheduler at end time) → finalise.
    await t.prisma.auction.update({ where: { id: auctionId }, data: { endsAt: new Date(Date.now() - 1000) } });
    await t.app.get(AuctionSchedulerService).tick();
    expect((await t.prisma.auction.findUniqueOrThrow({ where: { id: auctionId } })).status).toBe('CLOSED');
    await s.manager.agent.post(`/api/v1/admin/auctions/${auctionId}/finalize`).expect(200);
    const done = await t.prisma.auction.findUniqueOrThrow({ where: { id: auctionId } });
    expect(done.status).toBe('COMPLETED');
    expect(done.winningAmount?.toString()).toBe('3100');
    const winnerId = done.winnerId!;
    expect([bob.user.id, carol.user.id]).toContain(winnerId);
    const outcomes = await t.prisma.auctionRegistration.findMany({ where: { auctionId }, select: { userId: true, outcome: true } });
    expect(outcomes.find((o) => o.userId === winnerId)?.outcome).toBe('WON');
    expect(outcomes.find((o) => o.userId === alice.user.id)?.outcome).toBe('LOST');

    // Only the winner can submit the auction payment, for the winning amount.
    const winner = winnerId === bob.user.id ? bob : carol;
    await alice.agent.post('/api/v1/me/payments').send({ category: 'AUCTION_PAYMENT', auctionId, reference: telebirrRef(), senderPhone: alice.payload.phone, amount: 3100, transactionDate: new Date().toISOString() }).expect(403);
    const final = await winner.agent.post('/api/v1/me/payments').send({ category: 'AUCTION_PAYMENT', auctionId, reference: telebirrRef(), senderPhone: winner.payload.phone, amount: 3100, transactionDate: new Date().toISOString() }).expect(201);
    expect(final.body).toMatchObject({ category: 'AUCTION_PAYMENT', expectedAmount: '3100', status: 'PENDING_VERIFICATION' });
  });

  it('voids a bid only with a second person’s approval', async () => {
    const s = await team();
    const auctionId = await publishedAuction(s.manager.agent);
    const alice = await approvedBidder(s, auctionId);
    const bob = await approvedBidder(s, auctionId);
    await goLive(s.manager.agent, auctionId);
    await alice.agent.post(`/api/v1/auctions/${auctionId}/bids`).send({ amount: 3000 }).expect(201);
    const bobBid = await bob.agent.post(`/api/v1/auctions/${auctionId}/bids`).send({ amount: 3500 }).expect(201);

    const req = await s.manager.agent.post(`/api/v1/admin/bids/${bobBid.body.id}/void-request`).send({ reason: 'Bidder reported a mistyped amount' }).expect(200);
    expect((await t.prisma.auction.findUniqueOrThrow({ where: { id: auctionId } })).currentBidId).toBe(bobBid.body.id);
    await s.manager.agent.post(`/api/v1/admin/approvals/${req.body.id}/approve`).send({}).expect(403); // no approver permission
    const approver = await createStaff(t, { departments: [{ key: 'AUCTIONS' }], permissions: ['approvals.auctions'] });
    const requester = await createStaff(t, { departments: [{ key: 'AUCTIONS' }], permissions: ['approvals.auctions'] });
    const own = await requester.agent.post(`/api/v1/admin/bids/${bobBid.body.id}/void-request`).send({ reason: 'duplicate request attempt' }).expect(409);
    expect(own.body.code).toBe('APPROVAL_PENDING');
    await approver.agent.post(`/api/v1/admin/approvals/${req.body.id}/approve`).send({ note: 'Confirmed with the bidder' }).expect(200);

    const a = await t.prisma.auction.findUniqueOrThrow({ where: { id: auctionId } });
    expect(a.currentBidAmount?.toString()).toBe('3000');
    expect(await t.prisma.bidVoid.count({ where: { bidId: bobBid.body.id } })).toBe(1);
    expect(await t.prisma.bid.count({ where: { id: bobBid.body.id } })).toBe(1); // the bid itself is never deleted
  });

  it('cancelling a paid auction needs approval, which approves its refunds too; a Telebirr one is still sent and confirmed by two other people', async () => {
    const s = await team();
    const auctionId = await publishedAuction(s.manager.agent);
    const bidder = await approvedBidder(s, auctionId);

    const cancel = await s.manager.agent.post(`/api/v1/admin/auctions/${auctionId}/cancel`).send({ reason: 'Registration goal will not be met' }).expect(200);
    expect(cancel.body).toMatchObject({ cancelled: false, approvalRequired: true });
    // The approver sees what approving pays out.
    const request = await t.prisma.approvalRequest.findUniqueOrThrow({ where: { id: cancel.body.approvalId } });
    expect((request.payload as Record<string, unknown>).refunds).toBe('1 · 250.00 ETB: 1 for finance to send by Telebirr (250.00 ETB)');
    await s.superAdmin.agent.post(`/api/v1/admin/approvals/${cancel.body.approvalId}/approve`).send({ note: 'Agreed' }).expect(200);
    expect((await t.prisma.auction.findUniqueOrThrow({ where: { id: auctionId } })).status).toBe('CANCELLED');

    // No review or approval of its own: approving the cancellation approved the refund, in full.
    const refund = await t.prisma.refund.findFirstOrThrow({ where: { paymentId: bidder.paymentId } });
    expect(refund).toMatchObject({ status: 'APPROVED', origin: 'AUCTION_CANCELLED', method: 'MANUAL', approverId: s.superAdmin.user.id, reviewerId: null, providerKey: null });
    expect(refund.approvedAmount?.toString()).toBe('250');
    expect(refund.originalAmount.toString()).toBe('250');
    const note = await t.prisma.notification.findFirstOrThrow({ where: { userId: bidder.user.id, type: 'REFUND' } });
    expect(note.messageKey).toBe('refund.cancelledTelebirr');
    expect(await t.prisma.auditLog.count({ where: { action: 'refund.approved', entityId: refund.id, actorId: s.superAdmin.user.id } })).toBe(1);

    // The customer cannot open a second refund for the same payment.
    const dup = await bidder.agent.post('/api/v1/me/refunds').send({ paymentId: bidder.paymentId, originalReference: refund.originalReference, customerPhone: bidder.payload.phone.replace(/^0/, '+251'), destinationPhone: '0911000999', reason: 'Please refund my fee' });
    expect([400, 409]).toContain(dup.status);

    const checker = await createStaff(t, { departments: [{ key: 'REFUNDS' }], name: 'Checker' });
    const processor = s.verifierB; // FINANCE: refunds.process

    // The money still moves through separate hands: one sends it, another confirms it in the statement.
    await processor.agent.post(`/api/v1/admin/refunds/${refund.id}/complete`).send({ transferConfirmed: true, note: 'x' }).expect(403); // no verify permission
    await processor.agent.post(`/api/v1/admin/refunds/${refund.id}/start-processing`).expect(200);
    await checker.agent.post(`/api/v1/admin/refunds/${refund.id}/complete`).send({ transferConfirmed: true, note: 'too early' }).expect(400); // nothing recorded yet
    const transferRef = telebirrRef();
    await processor.agent.post(`/api/v1/admin/refunds/${refund.id}/record-transfer`).send({ transferReference: transferRef, destinationPhone: refund.destinationPhone, transferredAt: new Date().toISOString() }).expect(200);
    expect((await t.prisma.refund.findUniqueOrThrow({ where: { id: refund.id } })).status).toBe('PROCESSING'); // recorded ≠ completed

    // A refund transfer reference can never double as an incoming payment.
    const c = await registerAndSignIn(t);
    const other = await publishedAuction(s.manager.agent, { title: 'Washing machine' });
    const r2 = await c.agent.post(`/api/v1/auctions/${other}/register`).expect(201);
    await c.agent.post('/api/v1/me/payments').send({ category: 'REGISTRATION_FEE', registrationId: r2.body.id, reference: transferRef, senderPhone: c.payload.phone, amount: 250, transactionDate: new Date().toISOString() }).expect(409);

    await checker.agent.post(`/api/v1/admin/refunds/${refund.id}/complete`).send({ transferConfirmed: true, note: 'Seen in Telebirr statement' }).expect(200);
    const done = await t.prisma.refund.findUniqueOrThrow({ where: { id: refund.id } });
    expect(done).toMatchObject({ status: 'COMPLETED', processorId: processor.user.id, completedById: checker.user.id, approverId: s.superAdmin.user.id });
    expect((await t.prisma.auctionRegistration.findUniqueOrThrow({ where: { id: bidder.registrationId } })).status).toBe('REFUNDED');

    const events = await t.prisma.refundEvent.findMany({ where: { refundId: refund.id }, orderBy: { createdAt: 'asc' } });
    expect(events.map((e) => e.type)).toEqual(['REQUESTED', 'APPROVED', 'PROCESSING_STARTED', 'TRANSFER_RECORDED', 'COMPLETED']);
    expect(events[1]).toMatchObject({ actorId: s.superAdmin.user.id, note: 'Approved with the auction’s cancellation.' });
    await expect(t.prisma.refund.update({ where: { id: refund.id }, data: { approvedAmount: 1 } })).rejects.toThrow(/cannot be changed/);
  });

  it('applies record-level separation of duties even to people holding every refund permission (strict mode)', async () => {
    await strictMode(t.prisma);
    const s = await team();
    const auctionId = await publishedAuction(s.manager.agent);
    const bidder = await approvedBidder(s, auctionId);
    const ref = (await t.prisma.payment.findUniqueOrThrow({ where: { id: bidder.paymentId } })).reference;

    // Customer-initiated refund: details must match the original payment.
    const wrong = await bidder.agent.post('/api/v1/me/refunds').send({ paymentId: bidder.paymentId, originalReference: 'CHK000WRONG1', customerPhone: bidder.payload.phone, destinationPhone: bidder.payload.phone, reason: 'I can no longer attend' }).expect(400);
    expect(wrong.body.code).toBe('DETAILS_MISMATCH');
    const req = await bidder.agent.post('/api/v1/me/refunds').send({ paymentId: bidder.paymentId, originalReference: ref.toLowerCase(), customerPhone: bidder.payload.phone, destinationPhone: bidder.payload.phone, reason: 'I can no longer attend' }).expect(201);

    const both = await createStaff(t, { departments: [{ key: 'REFUNDS' }], permissions: ['refunds.approve'] });
    await both.agent.post(`/api/v1/admin/refunds/${req.body.id}/start-review`).expect(200);
    await both.agent.post(`/api/v1/admin/refunds/${req.body.id}/review`).send({ recommendation: 'APPROVE', note: 'Before bidding opened' }).expect(200);
    const self = await both.agent.post(`/api/v1/admin/refunds/${req.body.id}/approve`).send({ approvedAmount: 250, note: 'self approval' }).expect(403);
    expect(self.body.code).toBe('SOD_SAME_PERSON');
  });

  it('reopens a decided payment only through an approved request (strict mode)', async () => {
    await strictMode(t.prisma);
    const s = await team();
    const auctionId = await publishedAuction(s.manager.agent);
    const c = await registerAndSignIn(t);
    const reg = await c.agent.post(`/api/v1/auctions/${auctionId}/register`).expect(201);
    const pay = await c.agent.post('/api/v1/me/payments').send({ category: 'REGISTRATION_FEE', registrationId: reg.body.id, reference: telebirrRef(), senderPhone: c.payload.phone, amount: 250, transactionDate: new Date().toISOString() }).expect(201);
    await s.verifierA.agent.post(`/api/v1/admin/payments/${pay.body.id}/claim`).expect(200);
    await s.verifierA.agent.post(`/api/v1/admin/payments/${pay.body.id}/approve`).send({ referenceConfirmed: true, amountConfirmed: true, senderConfirmed: true, note: 'Checked in statement' }).expect(200);

    // The requester cannot approve their own request; a different approver can.
    const requester = await createStaff(t, { departments: [{ key: 'FINANCE' }], permissions: ['approvals.finance'] });
    const approver = await createStaff(t, { permissions: ['approvals.finance'] });
    const approval = await requester.agent.post(`/api/v1/admin/payments/${pay.body.id}/reopen-request`).send({ reason: 'Reference not found in the statement on re-check' }).expect(200);
    expect((await requester.agent.post(`/api/v1/admin/approvals/${approval.body.id}/approve`).send({}).expect(403)).body.code).toBe('SELF_APPROVAL');
    expect((await t.prisma.payment.findUniqueOrThrow({ where: { id: pay.body.id } })).status).toBe('APPROVED');
    await approver.agent.post(`/api/v1/admin/approvals/${approval.body.id}/approve`).send({ note: 'Re-check agreed' }).expect(200);

    expect((await t.prisma.payment.findUniqueOrThrow({ where: { id: pay.body.id } })).status).toBe('PENDING_VERIFICATION');
    expect((await t.prisma.auctionRegistration.findUniqueOrThrow({ where: { id: reg.body.id } })).status).toBe('PENDING_PAYMENT');

    // The original verifier may not re-approve a reopened payment; a colleague can.
    await s.verifierA.agent.post(`/api/v1/admin/payments/${pay.body.id}/claim`).expect(200);
    const again = await s.verifierA.agent.post(`/api/v1/admin/payments/${pay.body.id}/approve`).send({ referenceConfirmed: true, amountConfirmed: true, senderConfirmed: true, note: 'again' }).expect(403);
    expect(again.body.code).toBe('SOD_SAME_PERSON');
    await s.verifierA.agent.post(`/api/v1/admin/payments/${pay.body.id}/release`).expect(200);
    await s.verifierB.agent.post(`/api/v1/admin/payments/${pay.body.id}/claim`).expect(200);
    await s.verifierB.agent.post(`/api/v1/admin/payments/${pay.body.id}/approve`).send({ referenceConfirmed: true, amountConfirmed: true, senderConfirmed: true, note: 'Confirmed on second check' }).expect(200);
    expect((await t.prisma.paymentEvent.findMany({ where: { paymentId: pay.body.id }, orderBy: { createdAt: 'asc' } })).map((e) => e.type))
      .toEqual(['SUBMITTED', 'CLAIMED', 'APPROVED', 'REOPENED', 'CLAIMED', 'RELEASED', 'CLAIMED', 'APPROVED']);
  });

  it('shows dashboard metrics only to people allowed to see each area', async () => {
    const s = await team();
    const auctionId = await publishedAuction(s.manager.agent);
    await approvedBidder(s, auctionId);
    const fin = await s.verifierA.agent.get('/api/v1/admin/dashboard').expect(200);
    expect(fin.body.payments).toBeDefined();
    expect(fin.body.finance.received).toBe(250);
    expect(fin.body.auctions).toBeUndefined();
    const mgr = await s.manager.agent.get('/api/v1/admin/dashboard').expect(200);
    expect(mgr.body.auctions.upcoming).toBe(1);
    expect(mgr.body.payments).toBeUndefined();
    expect(mgr.body.finance).toBeUndefined();
    const sa = await s.superAdmin.agent.get('/api/v1/admin/dashboard').expect(200);
    expect(sa.body.customers.total).toBe(1);
    expect(sa.body.customers.verified).toBe(1);

    const csv = await s.superAdmin.agent.get('/api/v1/admin/reports/payments.csv').expect(200);
    expect(csv.text).toContain('Telebirr reference');
    await s.manager.agent.get('/api/v1/admin/reports/payments.csv').expect(403);
  });
});
