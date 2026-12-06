import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import { AuctionStatus, DisputeStatus, Prisma, RegistrationStatus } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { AppConfig, CONFIG } from '../config/configuration';
import { AccessService } from '../access/access.service';
import { AuditService } from '../audit/audit.service';
import { ActivityService } from '../activity/activity.service';
import { ApprovalsService } from '../approvals/approvals.service';
import { RefundsService } from '../payments/refunds.service';
import { Actor } from '../common/decorators';
import { RequestContext } from '../common/utils/request-context';
import { conflict, forbid, invalid, notFound, page, statusFilter } from '../common/errors';
import { has, seesWholeQueue } from '../access/access.types';
import { AuctionsService, CONFIRMED_REGISTRATION } from './auctions.service';
import { notice } from '../notifications/messages';
import { BIDDER_IDENTITY, hiddenUsername } from './bidder-name';
import { AuctionSort, DisputeInputDto, PublicAuctionQuery } from './dto';

const PUBLIC_STATUSES = ['PUBLISHED', 'LIVE', 'PAUSED', 'CLOSED', 'COMPLETED', 'CANCELLED'] as const;

/** ORDER BY for each public sort. Fixed SQL fragments only: user input never reaches them. */
const PUBLIC_SORT_SQL: Record<AuctionSort, Prisma.Sql> = {
  // Live first (closing soonest), then open for registration (opening soonest), then finished (most recent).
  recommended: Prisma.sql`
    CASE WHEN a.status IN ('LIVE', 'PAUSED') THEN 0 WHEN a.status = 'PUBLISHED' THEN 1 ELSE 2 END,
    CASE WHEN a.status IN ('LIVE', 'PAUSED') THEN a."endsAt" END ASC NULLS LAST,
    CASE WHEN a.status = 'PUBLISHED' THEN a."startsAt" END ASC NULLS LAST,
    a."endsAt" DESC`,
  // The next deadline that matters: closing time once bidding is open, opening time before that.
  ending_soon: Prisma.sql`CASE WHEN a.status = 'PUBLISHED' THEN a."startsAt" ELSE a."endsAt" END ASC`,
  newest: Prisma.sql`COALESCE(a."publishedAt", a."createdAt") DESC`,
  price_low: Prisma.sql`COALESCE(a."currentBidAmount", a."startingBid") ASC`,
  price_high: Prisma.sql`COALESCE(a."currentBidAmount", a."startingBid") DESC`,
  most_bids: Prisma.sql`a."bidCount" DESC, a."endsAt" ASC`,
};

/** Customer-facing auctions: browsing, registering, bidding, disputes — plus the admin queues for them. */
@Injectable()
export class BiddingService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auctions: AuctionsService,
    private readonly audit: AuditService,
    private readonly activity: ActivityService,
    private readonly approvals: ApprovalsService,
    private readonly refunds: RefundsService,
    private readonly access: AccessService,
    @Inject(CONFIG) private readonly config: AppConfig,
  ) {}

  onModuleInit() {
    this.approvals.register('BID_VOID', async (tx, approval, decider) => {
      await this.performVoid(tx, approval.entityId, approval.reason, approval.id, decider);
    });
  }

  /** Staff accounts never take part in auctions (conflict of interest). */
  private async assertCustomer(userId: string) {
    const staff = await this.prisma.userRole.count({ where: { userId, role: { level: { not: 'CUSTOMER' } } } });
    if (staff) throw forbid('Staff accounts cannot register for or bid in auctions.', 'STAFF_CANNOT_BID');
  }

  /**
   * Joining an auction needs a verified email or phone, so that a winner can be reached. Not required
   * while email sending is off, because people could not verify.
   */
  private async needsVerification(userId: string) {
    if (!this.config.email) return false;
    const u = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { emailVerifiedAt: true, phoneVerifiedAt: true } });
    return !u.emailVerifiedAt && !u.phoneVerifiedAt;
  }

  // ---------------------------------------------------------------- public catalogue

  private publicCard(a: any, confirmed: number) {
    return {
      id: a.id, title: a.title, summary: a.summary, status: a.status, condition: a.condition, location: a.location,
      category: a.category ? { id: a.category.id, name: a.category.name } : null,
      startingBid: a.startingBid, minIncrement: a.minIncrement, registrationFee: a.registrationFee, registrationGoal: a.registrationGoal,
      registrationClosesAt: a.registrationClosesAt, startsAt: a.startsAt, endsAt: a.endsAt, requireEligibilityReview: a.requireEligibilityReview,
      currentBidAmount: a.currentBidAmount, bidCount: a.bidCount, confirmedRegistrations: confirmed,
      winningAmount: a.status === 'COMPLETED' ? a.winningAmount : null,
      coverImageUrl: a.images?.[0] ? `/api/v1/auctions/${a.id}/images/${a.images[0].id}` : null,
    };
  }

  async listPublic(q: PublicAuctionQuery) {
    const phase = q.phase ?? 'all';
    const statuses: AuctionStatus[] =
      phase === 'upcoming' ? ['PUBLISHED']
        : phase === 'live' ? ['LIVE', 'PAUSED']
          : phase === 'active' ? ['LIVE', 'PAUSED', 'PUBLISHED']
            : phase === 'ended' ? ['CLOSED', 'COMPLETED']
              : PUBLIC_STATUSES.filter((s) => s !== 'CANCELLED');
    const now = new Date();
    const where: Prisma.AuctionWhereInput = {
      status: { in: statuses },
      // A lot whose closing time passed before bidding ever opened (goal missed) is not open for anyone.
      NOT: { status: 'PUBLISHED', endsAt: { lte: now } },
      ...(q.categoryId ? { categoryId: q.categoryId } : {}),
      ...(q.q ? { title: { contains: q.q, mode: 'insensitive' } } : {}),
    };
    const include = { category: true, images: { orderBy: { sortOrder: 'asc' as const }, take: 1, select: { id: true } } };
    const skip = (q.page - 1) * q.limit;

    let items: Prisma.AuctionGetPayload<{ include: typeof include }>[];
    let total: number;
    if (!q.sort) {
      [items, total] = await this.prisma.$transaction([
        this.prisma.auction.findMany({ where, include, orderBy: [{ startsAt: phase === 'ended' ? 'desc' : 'asc' }], skip, take: q.limit }),
        this.prisma.auction.count({ where }),
      ]);
    } else {
      // Sorts that Prisma cannot express (price = current bid, else starting bid; live first) pick the ids in SQL.
      const ids = await this.prisma.$queryRaw<{ id: string }[]>`
        SELECT a.id FROM "Auction" a
        WHERE a.status::text = ANY(${statuses as string[]}::text[])
          AND NOT (a.status = 'PUBLISHED' AND a."endsAt" <= ${now})
          ${q.categoryId ? Prisma.sql`AND a."categoryId" = ${q.categoryId}::uuid` : Prisma.empty}
          ${q.q ? Prisma.sql`AND position(lower(${q.q}) in lower(a.title)) > 0` : Prisma.empty}
        ORDER BY ${PUBLIC_SORT_SQL[q.sort]}, a.id
        LIMIT ${q.limit} OFFSET ${skip}`;
      const rows = ids.length ? await this.prisma.auction.findMany({ where: { id: { in: ids.map((r) => r.id) } }, include }) : [];
      const byId = new Map(rows.map((r) => [r.id, r]));
      items = ids.map((r) => byId.get(r.id)).filter((r): r is NonNullable<typeof r> => !!r);
      total = await this.prisma.auction.count({ where });
    }
    const confirmed = await this.auctions.confirmedCounts(items.map((a) => a.id));
    return page(items.map((a) => this.publicCard(a, confirmed.get(a.id) ?? 0)), total, q.page, q.limit);
  }

  async getPublic(id: string) {
    const a = await this.prisma.auction.findFirst({
      where: { id, status: { in: [...PUBLIC_STATUSES] } },
      include: { category: true, images: { orderBy: { sortOrder: 'asc' }, select: { id: true } } },
    });
    if (!a) throw notFound('Auction');
    const confirmed = (await this.auctions.confirmedCounts([id])).get(id) ?? 0;
    return {
      ...this.publicCard(a, confirmed),
      description: a.description, specifications: a.specifications, cancelReason: a.status === 'CANCELLED' ? a.cancelReason : null,
      images: a.images.map((i) => `/api/v1/auctions/${id}/images/${i.id}`),
    };
  }

  /** Public history: bidders appear by a partly hidden Telegram username, or by their per-auction number. */
  async publicBids(auctionId: string) {
    const a = await this.prisma.auction.findFirst({ where: { id: auctionId, status: { in: [...PUBLIC_STATUSES] } }, select: { id: true } });
    if (!a) throw notFound('Auction');
    const bids = await this.prisma.bid.findMany({
      where: { auctionId }, orderBy: { sequence: 'desc' }, take: 50,
      select: { id: true, amount: true, createdAt: true, sequence: true, void: { select: { id: true } }, registration: { select: { bidderNumber: true } }, user: { select: BIDDER_IDENTITY } },
    });
    return bids.map((b) => ({
      id: b.id, amount: b.amount, createdAt: b.createdAt, sequence: b.sequence, voided: !!b.void,
      bidder: hiddenUsername(b.user) ?? `Bidder ${b.registration.bidderNumber}`, bidderNumber: b.registration.bidderNumber,
    }));
  }

  // ---------------------------------------------------------------- registrations (customer)

  async register(userId: string, auctionId: string, ctx: RequestContext) {
    await this.assertCustomer(userId);
    if (await this.needsVerification(userId)) throw forbid('Verify your email address first. You can do it in Settings, under Profile.', 'CONTACT_NOT_VERIFIED');
    return this.prisma.$transaction(async (tx) => {
      const a = await this.auctions.lock(tx, auctionId);
      const now = new Date();
      if (!['PUBLISHED', 'LIVE', 'PAUSED'].includes(a.status)) throw invalid('Registration is not open for this auction.', 'REGISTRATION_CLOSED');
      if ((a.registrationClosesAt && a.registrationClosesAt <= now) || a.endsAt <= now) throw invalid('Registration for this auction has closed.', 'REGISTRATION_CLOSED');

      const existing = await tx.auctionRegistration.findUnique({ where: { auctionId_userId: { auctionId, userId } } });
      const freeEntry = a.registrationFee.lte(0);
      // Free entry needs no payment check: approve at once unless this lot requires a manual review.
      const initial = !freeEntry ? 'PENDING_PAYMENT' : a.requireEligibilityReview ? 'PAYMENT_VERIFIED' : 'APPROVED';
      if (existing) {
        if (existing.status !== 'WITHDRAWN') throw conflict('You are already registered for this auction.', 'ALREADY_REGISTERED');
        const r = await tx.auctionRegistration.update({ where: { id: existing.id }, data: { status: initial } });
        await this.activity.log(userId, 'AUCTION_REGISTERED', ctx, { auctionId });
        return r;
      }
      const max = await tx.auctionRegistration.aggregate({ where: { auctionId }, _max: { bidderNumber: true } });
      const r = await tx.auctionRegistration.create({
        data: { auctionId, userId, bidderNumber: (max._max.bidderNumber ?? 0) + 1, status: initial },
      });
      await this.activity.log(userId, 'AUCTION_REGISTERED', ctx, { auctionId });
      await tx.notification.create({
        data: { userId, type: 'AUCTION', ...(freeEntry ? notice(initial === 'APPROVED' ? 'auction.registeredFree' : 'auction.registeredFreeReview', { title: a.title }) : notice('auction.registeredPay', { title: a.title, fee: a.registrationFee.toString() })) },
      });
      return r;
    });
  }

  async withdraw(userId: string, auctionId: string, ctx: RequestContext) {
    // Locks the registration like payment submission does, so a withdrawal and a payment cannot interleave.
    await this.prisma.$transaction(async (tx) => {
      const found = await tx.auctionRegistration.findUnique({ where: { auctionId_userId: { auctionId, userId } }, select: { id: true } });
      if (!found) throw notFound('Registration');
      await tx.$queryRaw`SELECT id FROM "AuctionRegistration" WHERE id = ${found.id}::uuid FOR UPDATE`;
      const r = await tx.auctionRegistration.findUniqueOrThrow({ where: { id: found.id }, include: { payments: { where: { status: { not: 'REJECTED' } } } } });
      if (r.status !== 'PENDING_PAYMENT' || r.payments.length) throw invalid('You can only withdraw before submitting a payment. After paying, request a refund instead.', 'CANNOT_WITHDRAW');
      await tx.auctionRegistration.update({ where: { id: r.id }, data: { status: 'WITHDRAWN' } });
    });
    await this.activity.log(userId, 'AUCTION_REGISTRATION_WITHDRAWN', ctx, { auctionId });
    return { ok: true };
  }

  myRegistrations(userId: string) {
    return this.prisma.auctionRegistration.findMany({
      where: { userId }, orderBy: { createdAt: 'desc' },
      include: {
        auction: { select: { id: true, title: true, status: true, startsAt: true, endsAt: true, registrationFee: true, currentBidAmount: true, currentBidId: true, winnerId: true, winningAmount: true, images: { orderBy: { sortOrder: 'asc' }, take: 1, select: { id: true } } } },
        payments: { orderBy: { createdAt: 'desc' }, select: { id: true, status: true, category: true, submittedAmount: true, reference: true, createdAt: true } },
      },
    }).then((rows) => rows.map(({ auction, ...r }) => ({
      ...r,
      auction: { ...auction, images: undefined, coverImageUrl: auction.images[0] ? `/api/v1/auctions/${auction.id}/images/${auction.images[0].id}` : null },
    })));
  }

  /** Everything the auction page needs about the signed-in customer's participation. */
  async myStanding(userId: string, auctionId: string) {
    const r = await this.prisma.auctionRegistration.findUnique({
      where: { auctionId_userId: { auctionId, userId } },
      include: { payments: { orderBy: { createdAt: 'desc' } } },
    });
    const needsVerification = await this.needsVerification(userId);
    if (!r) return { registration: null, myHighestBid: null, isLeading: false, auctionPayment: null, needsVerification };
    const [mine, auction, auctionPayment] = await Promise.all([
      this.prisma.bid.findFirst({ where: { auctionId, userId, void: null }, orderBy: { amount: 'desc' } }),
      this.prisma.auction.findUniqueOrThrow({ where: { id: auctionId }, select: { currentBidId: true } }),
      this.prisma.payment.findFirst({ where: { auctionId, userId, category: 'AUCTION_PAYMENT' }, orderBy: { createdAt: 'desc' } }),
    ]);
    return { registration: r, myHighestBid: mine?.amount ?? null, isLeading: !!mine && auction.currentBidId === mine.id, auctionPayment, needsVerification };
  }

  // ---------------------------------------------------------------- bidding

  async placeBid(userId: string, auctionId: string, amount: number, ctx: RequestContext) {
    await this.assertCustomer(userId);
    const result = await this.prisma.$transaction(async (tx) => {
      const a = await this.auctions.lock(tx, auctionId);
      const now = new Date();
      if (a.status !== 'LIVE') throw invalid(a.status === 'PAUSED' ? 'Bidding is paused for this auction.' : 'Bidding is not open for this auction.', 'BIDDING_CLOSED');
      if (now < a.startsAt || now >= a.endsAt) throw invalid('Bidding is not open right now.', 'BIDDING_CLOSED');
      const reg = await tx.auctionRegistration.findUnique({ where: { auctionId_userId: { auctionId, userId } } });
      if (!reg || reg.status !== 'APPROVED') throw forbid('Your registration for this auction must be approved before you can bid.', 'NOT_ELIGIBLE');
      // A fee that is being refunded no longer pays for this registration.
      if (await tx.refund.count({ where: { status: { not: 'REJECTED' }, payment: { registrationId: reg.id } } })) {
        throw forbid('A refund of your registration fee is in progress, so you cannot bid in this auction.', 'REFUND_OPEN');
      }

      const bid = new Prisma.Decimal(amount);
      const minimum = a.currentBidAmount ? a.currentBidAmount.add(a.minIncrement) : a.startingBid;
      if (bid.lt(minimum)) throw invalid(`Your bid must be at least ${minimum.toString()} ETB.`, 'BID_TOO_LOW', { amount: [`Bid at least ${minimum.toString()} ETB.`] });
      // Guard against fat-finger bids: no single jump of more than 10× the minimum.
      if (bid.gt(minimum.mul(10))) throw invalid('That bid is much higher than needed. Check the amount and try again.', 'BID_TOO_HIGH', { amount: ['That looks like a typo.'] });

      let previousLeader: string | null = null;
      if (a.currentBidId) {
        const current = await tx.bid.findUnique({ where: { id: a.currentBidId }, select: { userId: true } });
        if (current?.userId === userId) throw invalid('You already have the highest bid.', 'ALREADY_LEADING');
        previousLeader = current?.userId ?? null;
      }
      const sequence = a.bidSequence + 1;
      const created = await tx.bid.create({
        data: { auctionId, userId, registrationId: reg.id, amount: bid, sequence, ipAddress: ctx.ip, userAgent: ctx.userAgent },
      });
      await tx.auction.update({ where: { id: auctionId }, data: { currentBidAmount: bid, currentBidId: created.id, bidCount: { increment: 1 }, bidSequence: sequence } });
      if (previousLeader) {
        await tx.notification.create({ data: { userId: previousLeader, auctionId, type: 'AUCTION', ...notice('auction.outbid', { title: a.title, amount: bid.toString() }) } });
      }
      return created;
    });
    await this.activity.log(userId, 'BID_PLACED', ctx, { auctionId, amount: result.amount.toString() });
    return { id: result.id, amount: result.amount, sequence: result.sequence, createdAt: result.createdAt };
  }

  myBids(userId: string) {
    return this.prisma.bid.findMany({
      where: { userId }, orderBy: { createdAt: 'desc' }, take: 100,
      select: { id: true, amount: true, createdAt: true, void: { select: { reason: true } }, auction: { select: { id: true, title: true, status: true, currentBidId: true, winningBidId: true } } },
    }).then((rows) => rows.map((b) => ({ ...b, leading: b.auction.currentBidId === b.id, won: b.auction.winningBidId === b.id, voided: !!b.void })));
  }

  // ---------------------------------------------------------------- disputes (customer)

  async openDispute(userId: string, dto: DisputeInputDto, ctx: RequestContext) {
    const reg = await this.prisma.auctionRegistration.findUnique({ where: { auctionId_userId: { auctionId: dto.auctionId, userId } } });
    if (!reg) throw forbid('You can only raise disputes about auctions you registered for.');
    if (dto.bidId && !(await this.prisma.bid.findFirst({ where: { id: dto.bidId, auctionId: dto.auctionId } }))) throw invalid('That bid does not belong to this auction.');
    const open = await this.prisma.bidDispute.count({ where: { raisedById: userId, auctionId: dto.auctionId, status: { in: ['OPEN', 'UNDER_REVIEW'] } } });
    if (open >= 3) throw invalid('You already have open disputes for this auction. Our team will get back to you.', 'TOO_MANY_DISPUTES');
    const d = await this.prisma.bidDispute.create({ data: { auctionId: dto.auctionId, bidId: dto.bidId ?? null, raisedById: userId, subject: dto.subject, description: dto.description } });
    await this.activity.log(userId, 'DISPUTE_OPENED', ctx, { auctionId: dto.auctionId, disputeId: d.id });
    return d;
  }

  myDisputes(userId: string) {
    return this.prisma.bidDispute.findMany({ where: { raisedById: userId }, orderBy: { createdAt: 'desc' }, include: { auction: { select: { id: true, title: true } } } });
  }

  // ---------------------------------------------------------------- admin: registrations

  async adminRegistrations(actor: Actor, q: { page: number; limit: number; status?: string; auctionId?: string; q?: string }) {
    const where: Prisma.AuctionRegistrationWhereInput = {
      ...(q.status ? { status: statusFilter(q.status, RegistrationStatus) } : {}),
      ...(q.auctionId ? { auctionId: q.auctionId } : {}),
      ...(q.q ? { user: { OR: [{ fullName: { contains: q.q, mode: 'insensitive' } }, { email: { contains: q.q, mode: 'insensitive' } }, { phone: { contains: q.q } }] } } : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.auctionRegistration.findMany({
        where, orderBy: { updatedAt: 'desc' }, skip: (q.page - 1) * q.limit, take: q.limit,
        include: {
          user: { select: { id: true, fullName: true, email: true, phone: true, status: true, createdAt: true } },
          auction: { select: { id: true, title: true, status: true, registrationFee: true } },
          eligibilityDecidedBy: { select: { id: true, fullName: true } },
          payments: { orderBy: { createdAt: 'desc' }, take: 1, select: { id: true, status: true, reference: true, submittedAmount: true, decidedBy: { select: { fullName: true } } } },
        },
      }),
      this.prisma.auctionRegistration.count({ where }),
    ]);
    return page(items, total, q.page, q.limit);
  }

  async decideEligibility(actor: Actor, id: string, approve: boolean, note?: string) {
    if (!approve && !note?.trim()) throw invalid('Explain why the registration is rejected.', 'VALIDATION_FAILED', { note: ['Give a reason.'] });
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "AuctionRegistration" WHERE id = ${id}::uuid FOR UPDATE`;
      const r = await tx.auctionRegistration.findUnique({ where: { id }, include: { auction: true, payments: { where: { status: 'APPROVED' } } } });
      if (!r) throw notFound('Registration');
      if (r.userId === actor.id) throw forbid('You cannot decide your own registration.', 'SELF_ACTION_FORBIDDEN');
      if (approve && r.status !== 'PAYMENT_VERIFIED') throw invalid('Only registrations waiting for a manual review can be approved.', 'INVALID_STATE');
      if (!approve && !['PAYMENT_VERIFIED', 'APPROVED'].includes(r.status)) throw invalid('Only verified or approved registrations can be rejected or revoked.', 'INVALID_STATE');
      if (!approve && r.status === 'APPROVED' && (await tx.bid.count({ where: { registrationId: id } }))) {
        throw invalid('This bidder has already placed bids. Void their bids first, then revoke.', 'HAS_BIDS');
      }
      if (['COMPLETED', 'CANCELLED'].includes(r.auction.status)) throw invalid('This auction has finished.', 'INVALID_STATE');
      // Strict separation of duties: the person who verified the money does not also grant bidding rights.
      if (approve && r.payments.some((p) => p.decidedById === actor.id) && (await this.access.strictSeparation(tx))) {
        throw forbid('You verified this payment, so another colleague must approve the bidding eligibility.', 'SOD_SAME_PERSON');
      }
      const updated = await tx.auctionRegistration.update({
        where: { id }, data: { status: approve ? 'APPROVED' : 'REJECTED', eligibilityDecidedById: actor.id, eligibilityDecidedAt: new Date(), eligibilityNote: note ?? null },
      });
      if (!approve) {
        for (const p of r.payments) await this.refunds.openSystemRefund(tx, p, 'STAFF', `Registration not approved: ${note}`, actor.id);
      }
      await this.audit.record(actor, { action: approve ? 'registration.approved' : r.status === 'APPROVED' ? 'registration.revoked' : 'registration.rejected', entityType: 'AuctionRegistration', entityId: id, departmentKey: 'REGISTRATION', before: { status: r.status }, after: { status: updated.status }, metadata: { note, auctionId: r.auctionId, userId: r.userId } }, tx);
      await tx.notification.create({
        data: approve
          ? { userId: r.userId, auctionId: r.auctionId, type: 'AUCTION', ...notice('auction.eligible', { title: r.auction.title }) }
          : { userId: r.userId, auctionId: r.auctionId, type: 'AUCTION', ...notice('auction.notEligible', { title: r.auction.title, note }) },
      });
      return updated;
    });
  }

  // ---------------------------------------------------------------- admin: bids

  async adminBids(auctionId: string, q: { page: number; limit: number }) {
    const [items, total] = await this.prisma.$transaction([
      this.prisma.bid.findMany({
        where: { auctionId }, orderBy: { sequence: 'desc' }, skip: (q.page - 1) * q.limit, take: q.limit,
        include: { user: { select: { id: true, fullName: true, email: true, phone: true, telegramUsername: true } }, registration: { select: { bidderNumber: true } }, void: { include: { voidedBy: { select: { fullName: true } } } } },
      }),
      this.prisma.bid.count({ where: { auctionId } }),
    ]);
    return page(items, total, q.page, q.limit);
  }

  recentBids(limit = 30) {
    return this.prisma.bid.findMany({
      orderBy: { createdAt: 'desc' }, take: limit,
      include: { user: { select: { id: true, fullName: true } }, auction: { select: { id: true, title: true, status: true } }, void: { select: { id: true } } },
    });
  }

  async requestVoid(actor: Actor, bidId: string, reason: string) {
    const bid = await this.prisma.bid.findUnique({ where: { id: bidId }, include: { auction: true, void: true } });
    if (!bid) throw notFound('Bid');
    if (bid.void) throw invalid('This bid is already void.', 'ALREADY_VOID');
    if (!['LIVE', 'PAUSED', 'CLOSED'].includes(bid.auction.status)) throw invalid('Bids can only be voided before results are final.', 'INVALID_STATE');
    return this.approvals.request(actor, { type: 'BID_VOID', entityType: 'Bid', entityId: bidId, reason, payload: { auctionId: bid.auctionId, amount: bid.amount.toString(), sequence: bid.sequence } });
  }

  private async performVoid(tx: Prisma.TransactionClient, bidId: string, reason: string, approvalId: string, decider: Actor) {
    const bid = await tx.bid.findUnique({ where: { id: bidId }, include: { void: true } });
    if (!bid) throw notFound('Bid');
    if (bid.void) throw invalid('This bid is already void.', 'ALREADY_VOID');
    const a = await this.auctions.lock(tx, bid.auctionId);
    if (!['LIVE', 'PAUSED', 'CLOSED'].includes(a.status)) throw invalid('Bids can only be voided before results are final.', 'INVALID_STATE');
    await tx.bidVoid.create({ data: { bidId, approvalId, reason, voidedById: decider.id } });
    // Recompute the leading bid from the remaining valid bids.
    const top = await tx.bid.findFirst({ where: { auctionId: a.id, void: null }, orderBy: [{ amount: 'desc' }, { sequence: 'asc' }] });
    await tx.auction.update({ where: { id: a.id }, data: { currentBidId: top?.id ?? null, currentBidAmount: top?.amount ?? null } });
    await this.audit.record(decider, { action: 'bid.voided', entityType: 'Bid', entityId: bidId, departmentKey: 'AUCTIONS', metadata: { reason, approvalId, auctionId: a.id, newLeadingBidId: top?.id ?? null } }, tx);
    await tx.notification.create({ data: { userId: bid.userId, type: 'AUCTION', ...notice('auction.bidVoided', { title: a.title, amount: bid.amount.toString(), reason }) } });
  }

  /**
   * A suspended or deactivated customer cannot win: every valid bid of theirs in an auction whose result is
   * not final yet is voided at once, and each auction's leading bid is recomputed. The suspension itself
   * already needed `customers.manage` and a fresh password, so each void is recorded as an approval that
   * was decided by the person who changed the account status.
   */
  async voidBidsOfInactiveCustomer(tx: Prisma.TransactionClient, userId: string, actor: Actor, statusReason: string) {
    const bids = await tx.bid.findMany({
      where: { userId, void: null, auction: { status: { in: ['LIVE', 'PAUSED', 'CLOSED'] } } },
      orderBy: { sequence: 'desc' }, select: { id: true, auctionId: true, amount: true, sequence: true },
    });
    const reason = `Account suspended: ${statusReason}`;
    for (const b of bids) {
      // A pending manual void request for the same bid would fail later (already void): withdraw it.
      await tx.approvalRequest.updateMany({ where: { type: 'BID_VOID', entityType: 'Bid', entityId: b.id, status: 'PENDING' }, data: { status: 'CANCELLED', decidedAt: new Date(), decisionNote: 'Bid voided automatically when the account was suspended.' } });
      const now = new Date();
      const approval = await tx.approvalRequest.create({
        data: {
          type: 'BID_VOID', status: 'APPROVED', entityType: 'Bid', entityId: b.id, reason, requestedById: actor.id, decidedById: actor.id, decidedAt: now, executedAt: now,
          decisionNote: 'Voided automatically because the customer’s account was suspended.', payload: { auctionId: b.auctionId, amount: b.amount.toString(), sequence: b.sequence, automatic: true },
        },
      });
      await this.performVoid(tx, b.id, reason, approval.id, actor);
    }
    return bids.length;
  }

  // ---------------------------------------------------------------- admin: disputes

  async adminDisputes(actor: Actor, q: { page: number; limit: number; status?: string }) {
    const where: Prisma.BidDisputeWhereInput = {
      ...(q.status ? { status: statusFilter(q.status, DisputeStatus) } : {}),
      ...(seesWholeQueue(actor) ? {} : { OR: [{ assignedToId: null }, { assignedToId: actor.id }] }),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.bidDispute.findMany({
        where, orderBy: [{ status: 'asc' }, { createdAt: 'desc' }], skip: (q.page - 1) * q.limit, take: q.limit,
        include: {
          auction: { select: { id: true, title: true, status: true } }, raisedBy: { select: { id: true, fullName: true, email: true, phone: true } },
          assignedTo: { select: { id: true, fullName: true } }, resolvedBy: { select: { id: true, fullName: true } },
          bid: { select: { id: true, amount: true, sequence: true, createdAt: true } },
        },
      }),
      this.prisma.bidDispute.count({ where }),
    ]);
    return page(items, total, q.page, q.limit);
  }

  async claimDispute(actor: Actor, id: string) {
    return this.prisma.$transaction(async (tx) => {
      const d = await tx.bidDispute.findUnique({ where: { id } });
      if (!d) throw notFound('Dispute');
      if (!['OPEN', 'UNDER_REVIEW'].includes(d.status)) throw invalid('This dispute is closed.', 'INVALID_STATE');
      if (d.assignedToId && d.assignedToId !== actor.id && !seesWholeQueue(actor)) throw forbid('A colleague is already handling this dispute.', 'ALREADY_ASSIGNED');
      const u = await tx.bidDispute.update({ where: { id }, data: { assignedToId: actor.id, status: 'UNDER_REVIEW' } });
      await this.audit.record(actor, { action: 'dispute.claimed', entityType: 'BidDispute', entityId: id, departmentKey: 'SUPPORT', before: { status: d.status, assignedToId: d.assignedToId }, after: { status: u.status, assignedToId: actor.id } }, tx);
      return u;
    });
  }

  async closeDispute(actor: Actor, id: string, resolved: boolean, resolution: string) {
    return this.prisma.$transaction(async (tx) => {
      const d = await tx.bidDispute.findUnique({ where: { id }, include: { auction: { select: { title: true } } } });
      if (!d) throw notFound('Dispute');
      if (!['OPEN', 'UNDER_REVIEW'].includes(d.status)) throw invalid('This dispute is already closed.', 'INVALID_STATE');
      if (d.assignedToId !== actor.id && !(seesWholeQueue(actor) && has(actor, 'disputes.manage'))) throw forbid('Claim this dispute before closing it.', 'NOT_ASSIGNED');
      const u = await tx.bidDispute.update({ where: { id }, data: { status: resolved ? 'RESOLVED' : 'DISMISSED', resolution, resolvedById: actor.id, resolvedAt: new Date() } });
      await this.audit.record(actor, { action: resolved ? 'dispute.resolved' : 'dispute.dismissed', entityType: 'BidDispute', entityId: id, departmentKey: 'SUPPORT', before: { status: d.status }, after: { status: u.status }, metadata: { resolution } }, tx);
      await tx.notification.create({ data: { userId: d.raisedById, type: 'AUCTION', ...notice(resolved ? 'auction.disputeResolved' : 'auction.disputeClosed', { title: d.auction.title, resolution }) } });
      return u;
    });
  }
}

export { CONFIRMED_REGISTRATION };
