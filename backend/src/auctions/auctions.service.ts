import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Auction, AuctionStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { AppConfig, CONFIG } from '../config/configuration';
import { AuditService } from '../audit/audit.service';
import { ApprovalsService } from '../approvals/approvals.service';
import { CancelRefundSummary, RefundsService } from '../payments/refunds.service';
import { ChapaRefundQueue } from '../payments/chapa-refund-queue';
import { Actor } from '../common/decorators';
import { conflict, invalid, notFound, page, statusFilter } from '../common/errors';
import { storeImage, UploadedImage } from '../common/images';
import { IMAGE_STORAGE, ImageStorage } from '../common/storage/image-storage';
import { WANTS_TELEGRAM_ALERTS } from '../notifications/telegram-alerts.service';
import { notice } from '../notifications/messages';
import { AuctionInputDto, AuctionListQuery, CategoryDto, REQUIRED_ON_CREATE } from './dto';

type Db = PrismaService | Prisma.TransactionClient;

const MAX_IMAGES = 12;
/** Registrations that count toward an auction's goal: the fee has been verified. */
export const CONFIRMED_REGISTRATION = { in: ['PAYMENT_VERIFIED', 'APPROVED'] as ('PAYMENT_VERIFIED' | 'APPROVED')[] };
const MONEY_FIELDS = ['startingBid', 'minIncrement', 'registrationFee', 'registrationGoal', 'requireEligibilityReview'] as const;
const SCHEDULE_FIELDS = ['startsAt', 'endsAt', 'registrationClosesAt'] as const;

const slugify = (s: string) => s.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'category';

/** Admin-side auction management: drafting, editing, photos, lifecycle and results. */
@Injectable()
export class AuctionsService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly approvals: ApprovalsService,
    private readonly refunds: RefundsService,
    private readonly refundQueue: ChapaRefundQueue,
    @Inject(CONFIG) private readonly config: AppConfig,
    @Inject(IMAGE_STORAGE) private readonly storage: ImageStorage,
  ) {}

  private readonly logger = new Logger(AuctionsService.name);

  onModuleInit() {
    this.approvals.register(
      'AUCTION_CANCEL',
      async (tx, approval, decider) => {
        await this.performCancel(tx, approval.entityId, approval.reason, decider, approval.requestedById, approval.id);
      },
      // The cancellation's Chapa refunds are committed: start sending them now rather than at the next poll.
      () => this.refundQueue.wake(),
    );
  }


  // ---------------------------------------------------------------- reads

  async list(q: AuctionListQuery) {
    const where: Prisma.AuctionWhereInput = {
      ...(q.status ? { status: statusFilter(q.status, AuctionStatus) } : {}),
      ...(q.categoryId ? { categoryId: q.categoryId } : {}),
      ...(q.q ? { title: { contains: q.q, mode: 'insensitive' } } : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.auction.findMany({
        where, orderBy: [{ startsAt: 'desc' }], skip: (q.page - 1) * q.limit, take: q.limit,
        include: { category: { select: { id: true, name: true } }, images: { orderBy: { sortOrder: 'asc' }, take: 1, select: { id: true } }, _count: { select: { registrations: true } } },
      }),
      this.prisma.auction.count({ where }),
    ]);
    const confirmed = await this.confirmedCounts(items.map((a) => a.id));
    return page(items.map(({ images, _count, ...a }) => ({
      ...a, coverImageUrl: images[0] ? `/api/v1/admin/auctions/${a.id}/images/${images[0].id}` : null,
      registrationCount: _count.registrations, confirmedRegistrations: confirmed.get(a.id) ?? 0,
    })), total, q.page, q.limit);
  }

  async confirmedCounts(ids: string[], db: Db = this.prisma) {
    if (!ids.length) return new Map<string, number>();
    const rows = await db.auctionRegistration.groupBy({ by: ['auctionId'], where: { auctionId: { in: ids }, status: CONFIRMED_REGISTRATION }, _count: { _all: true } });
    return new Map(rows.map((r) => [r.auctionId, r._count._all]));
  }

  async get(id: string) {
    const a = await this.prisma.auction.findUnique({
      where: { id },
      include: {
        category: true,
        images: { orderBy: { sortOrder: 'asc' } },
        createdBy: { select: { id: true, fullName: true } },
        winner: { select: { id: true, fullName: true, email: true, phone: true } },
      },
    });
    if (!a) throw notFound('Auction');
    const [byStatus, openDisputes, pendingApproval, paymentCount] = await Promise.all([
      this.prisma.auctionRegistration.groupBy({ by: ['status'], where: { auctionId: id }, _count: { _all: true } }),
      this.prisma.bidDispute.count({ where: { auctionId: id, status: { in: ['OPEN', 'UNDER_REVIEW'] } } }),
      this.prisma.approvalRequest.findFirst({ where: { entityType: 'Auction', entityId: id, status: 'PENDING' }, select: { id: true, type: true, reason: true, createdAt: true } }),
      this.prisma.payment.count({ where: { auctionId: id, status: { not: 'REJECTED' } } }),
    ]);
    const registrationStats = Object.fromEntries(byStatus.map((r) => [r.status, r._count._all]));
    return {
      ...a,
      images: a.images.map((i) => ({ id: i.id, sortOrder: i.sortOrder, url: `/api/v1/admin/auctions/${id}/images/${i.id}` })),
      registrationStats,
      confirmedRegistrations: (registrationStats.PAYMENT_VERIFIED ?? 0) + (registrationStats.APPROVED ?? 0),
      openDisputes,
      pendingApproval,
      /** Dates are locked once this is above zero (payments that were not rejected). */
      paymentCount,
    };
  }

  async image(auctionId: string, imageId: string, publicOnly: boolean) {
    const img = await this.prisma.auctionImage.findFirst({ where: { id: imageId, auctionId }, include: { auction: { select: { status: true } } } });
    if (!img || (publicOnly && img.auction.status === 'DRAFT')) throw notFound('Photo');
    const store = this.storage.get(img.storage);
    if (!store) throw notFound('Photo'); // stored somewhere this server is not configured for
    return { delivery: store.deliver(img.file), mime: img.mime };
  }

  // ---------------------------------------------------------------- writes

  private validateSchedule(a: { startsAt: Date; endsAt: Date; registrationClosesAt: Date | null; startingBid: Prisma.Decimal | number; minIncrement: Prisma.Decimal | number }) {
    if (a.endsAt <= a.startsAt) throw invalid('The closing date must be after the opening date.', 'VALIDATION_FAILED', { endsAt: ['Must be after the opening date.'] });
    if (a.endsAt.getTime() - a.startsAt.getTime() < 10 * 60_000) throw invalid('Bidding must run for at least 10 minutes.', 'VALIDATION_FAILED', { endsAt: ['Bidding must run for at least 10 minutes.'] });
    if (a.registrationClosesAt && a.registrationClosesAt > a.endsAt) throw invalid('Registration must close before bidding ends.', 'VALIDATION_FAILED', { registrationClosesAt: ['Must be before the closing date.'] });
    if (Number(a.minIncrement) > Number(a.startingBid)) throw invalid('The minimum increment cannot be larger than the starting bid.', 'VALIDATION_FAILED', { minIncrement: ['Cannot exceed the starting bid.'] });
  }

  private async assertCategory(id: string | null | undefined) {
    if (id && !(await this.prisma.auctionCategory.findUnique({ where: { id } }))) throw invalid('That category does not exist.', 'VALIDATION_FAILED', { categoryId: ['Choose a category from the list.'] });
  }

  async create(actor: Actor, dto: AuctionInputDto) {
    const missing = REQUIRED_ON_CREATE.filter((k) => dto[k] === undefined || dto[k] === null);
    if (missing.length) throw invalid('Fill in all required fields.', 'VALIDATION_FAILED', Object.fromEntries(missing.map((k) => [k, ['This field is required.']])));
    await this.assertCategory(dto.categoryId);
    this.validateSchedule({ startsAt: dto.startsAt!, endsAt: dto.endsAt!, registrationClosesAt: dto.registrationClosesAt ?? null, startingBid: dto.startingBid!, minIncrement: dto.minIncrement! });
    return this.prisma.$transaction(async (tx) => {
      const a = await tx.auction.create({
        data: {
          title: dto.title!, summary: dto.summary!, description: dto.description!, categoryId: dto.categoryId ?? null,
          condition: dto.condition ?? 'USED_GOOD', specifications: (dto.specifications ?? []) as unknown as Prisma.InputJsonValue, location: dto.location ?? null,
          startingBid: dto.startingBid!, minIncrement: dto.minIncrement!, registrationFee: dto.registrationFee!, registrationGoal: dto.registrationGoal!,
          registrationClosesAt: dto.registrationClosesAt ?? null, startsAt: dto.startsAt!, endsAt: dto.endsAt!, createdById: actor.id,
          requireEligibilityReview: dto.requireEligibilityReview ?? false,
        },
      });
      await this.audit.record(actor, { action: 'auction.created', entityType: 'Auction', entityId: a.id, departmentKey: 'AUCTIONS', after: a }, tx);
      return a;
    });
  }

  async update(actor: Actor, id: string, dto: AuctionInputDto) {
    const a = await this.prisma.auction.findUnique({ where: { id } });
    if (!a) throw notFound('Auction');
    if (['CLOSED', 'COMPLETED', 'CANCELLED'].includes(a.status)) throw invalid('This auction has ended and can no longer be edited.', 'AUCTION_LOCKED');

    const touched = Object.keys(dto).filter((k) => (dto as any)[k] !== undefined);
    const registrations = await this.prisma.auctionRegistration.count({ where: { auctionId: id, status: { notIn: ['WITHDRAWN'] } } });
    if (a.status !== 'DRAFT') {
      // Terms customers paid against are frozen: fees and prices once anyone has registered, dates once anyone
      // has paid (a payment that was not rejected), and everything once bidding has started.
      const lockedMoney = registrations > 0 || a.status !== 'PUBLISHED';
      const paid = await this.prisma.payment.count({ where: { auctionId: id, status: { not: 'REJECTED' } } });
      const lockedDates = paid > 0 || a.status !== 'PUBLISHED';
      // Forms send every date back; only a date that actually changes counts as an edit.
      // Compared to the minute: the admin form edits times in whole minutes.
      const time = (v: unknown) => (v instanceof Date ? Math.floor(v.getTime() / 60_000) : v ?? null);
      const dateChanged = (k: string) => time((dto as any)[k]) !== time((a as any)[k]);
      const blocked = touched.filter((k) => (lockedMoney && (MONEY_FIELDS as readonly string[]).includes(k)) || (lockedDates && (SCHEDULE_FIELDS as readonly string[]).includes(k) && dateChanged(k)));
      if (blocked.length) {
        throw invalid('Fees and prices are locked once customers have registered, dates once a customer has paid, and everything once bidding has started.', 'TERMS_LOCKED', Object.fromEntries(blocked.map((k) => [k, ['Locked for this auction.']])));
      }
    }
    if (dto.categoryId !== undefined) await this.assertCategory(dto.categoryId);
    // Only fields actually sent override the stored ones: the DTO carries absent fields as `undefined`,
    // which would otherwise wipe the dates (e.g. when editing only the text).
    const sent = Object.fromEntries(Object.entries(dto).filter(([, v]) => v !== undefined));
    const next = { ...a, ...sent, registrationClosesAt: dto.registrationClosesAt === undefined ? a.registrationClosesAt : dto.registrationClosesAt } as any;
    this.validateSchedule(next);

    return this.prisma.$transaction(async (tx) => {
      const data: Prisma.AuctionUncheckedUpdateInput = { version: { increment: 1 } };
      for (const k of touched) (data as any)[k] = k === 'specifications' ? (dto.specifications as unknown as Prisma.InputJsonValue) : (dto as any)[k];
      const updated = await tx.auction.update({ where: { id }, data });
      const before = Object.fromEntries(touched.map((k) => [k, (a as any)[k]]));
      const after = Object.fromEntries(touched.map((k) => [k, (updated as any)[k]]));
      await this.audit.record(actor, { action: 'auction.updated', entityType: 'Auction', entityId: id, departmentKey: 'AUCTIONS', before, after }, tx);
      return updated;
    });
  }

  async addImages(actor: Actor, id: string, files: UploadedImage[] | undefined) {
    const a = await this.prisma.auction.findUnique({ where: { id }, include: { _count: { select: { images: true } } } });
    if (!a) throw notFound('Auction');
    if (['COMPLETED', 'CANCELLED'].includes(a.status)) throw invalid('Photos cannot be changed on a finished auction.', 'AUCTION_LOCKED');
    if (!files?.length) throw invalid('Choose at least one photo.', 'VALIDATION_FAILED');
    if (a._count.images + files.length > MAX_IMAGES) throw invalid(`An auction can have up to ${MAX_IMAGES} photos.`, 'TOO_MANY_IMAGES');
    const stored: { file: string; mime: string; storage: string }[] = [];
    for (const f of files) stored.push(await storeImage(this.storage.active, `auctions/${id}`, f, this.config.auctionImageMaxBytes));
    return this.prisma.$transaction(async (tx) => {
      const max = await tx.auctionImage.aggregate({ where: { auctionId: id }, _max: { sortOrder: true } });
      let order = (max._max.sortOrder ?? -1) + 1;
      const rows = [];
      for (const s of stored) rows.push(await tx.auctionImage.create({ data: { auctionId: id, file: s.file, mime: s.mime, storage: s.storage, sortOrder: order++, uploadedById: actor.id } }));
      await this.audit.record(actor, { action: 'auction.images_added', entityType: 'Auction', entityId: id, departmentKey: 'AUCTIONS', after: { count: rows.length } }, tx);
      return rows.map((r) => ({ id: r.id, sortOrder: r.sortOrder, url: `/api/v1/admin/auctions/${id}/images/${r.id}` }));
    });
  }

  async removeImage(actor: Actor, id: string, imageId: string) {
    const img = await this.prisma.auctionImage.findFirst({ where: { id: imageId, auctionId: id }, include: { auction: true } });
    if (!img) throw notFound('Photo');
    if (['COMPLETED', 'CANCELLED'].includes(img.auction.status)) throw invalid('Photos cannot be changed on a finished auction.', 'AUCTION_LOCKED');
    if (img.auction.status !== 'DRAFT' && (await this.prisma.auctionImage.count({ where: { auctionId: id } })) <= 1) {
      throw invalid('A published auction must keep at least one photo.', 'LAST_IMAGE');
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.auctionImage.delete({ where: { id: imageId } });
      await this.audit.record(actor, { action: 'auction.image_removed', entityType: 'Auction', entityId: id, departmentKey: 'AUCTIONS', before: { imageId } }, tx);
    });
    // The record is gone either way; a file left behind in the store is harmless, so never fail here.
    await this.storage.get(img.storage)?.remove(img.file).catch((e: unknown) => this.logger.warn(`Could not delete photo ${img.file}: ${String(e)}`));
    return { ok: true };
  }

  async reorderImages(actor: Actor, id: string, imageIds: string[]) {
    const images = await this.prisma.auctionImage.findMany({ where: { auctionId: id }, select: { id: true } });
    const known = new Set(images.map((i) => i.id));
    if (imageIds.length !== known.size || imageIds.some((i) => !known.has(i))) throw invalid('Send every photo of this auction exactly once.', 'VALIDATION_FAILED');
    await this.prisma.$transaction(async (tx) => {
      for (const [i, imageId] of imageIds.entries()) await tx.auctionImage.update({ where: { id: imageId }, data: { sortOrder: i } });
      await this.audit.record(actor, { action: 'auction.images_reordered', entityType: 'Auction', entityId: id, departmentKey: 'AUCTIONS', after: imageIds }, tx);
    });
    return { ok: true };
  }

  // ---------------------------------------------------------------- lifecycle

  /** Locks the auction row for the rest of the transaction (serialises with bidding). */
  async lock(tx: Prisma.TransactionClient, id: string): Promise<Auction> {
    await tx.$queryRaw`SELECT id FROM "Auction" WHERE id = ${id}::uuid FOR UPDATE`;
    const a = await tx.auction.findUnique({ where: { id } });
    if (!a) throw notFound('Auction');
    return a;
  }

  private async transition(actor: Actor | null, id: string, allowed: AuctionStatus[], next: AuctionStatus, extra: Prisma.AuctionUncheckedUpdateInput, action: string, check?: (a: Auction, tx: Prisma.TransactionClient) => Promise<void>, metadata?: unknown) {
    return this.prisma.$transaction(async (tx) => {
      const a = await this.lock(tx, id);
      if (!allowed.includes(a.status)) throw invalid(`This auction is ${a.status.toLowerCase()}; that action is not available now.`, 'INVALID_STATE');
      if (check) await check(a, tx);
      const updated = await tx.auction.update({ where: { id }, data: { ...extra, status: next, version: { increment: 1 } } });
      await this.audit.record(actor, { action, entityType: 'Auction', entityId: id, departmentKey: 'AUCTIONS', before: { status: a.status }, after: { status: next }, metadata }, tx);
      return updated;
    });
  }

  publish(actor: Actor, id: string) {
    return this.transition(actor, id, ['DRAFT'], 'PUBLISHED', { publishedAt: new Date() }, 'auction.published', async (a, tx) => {
      if (a.startsAt <= new Date()) throw invalid('Move the opening date into the future before publishing.', 'SCHEDULE_IN_PAST');
      if ((await tx.auctionImage.count({ where: { auctionId: a.id } })) === 0) throw invalid('Add at least one photo before publishing.', 'NO_IMAGES');
      const customers = await tx.user.findMany({ where: WANTS_TELEGRAM_ALERTS, select: { id: true } });
      if (customers.length) {
        await tx.notification.createMany({
          data: customers.map((c) => ({ userId: c.id, auctionId: a.id, auctionCard: true, type: 'AUCTION' as const, ...notice('auction.new', { title: a.title, amount: a.startingBid.toString() }) })),
        });
      }
    });
  }

  openBidding(actor: Actor | null, id: string) {
    return this.transition(actor, id, ['PUBLISHED'], 'LIVE', {}, 'auction.bidding_opened', async (a, tx) => {
      if (a.startsAt > new Date()) throw invalid('Bidding cannot open before the scheduled opening time.', 'TOO_EARLY');
      if (a.endsAt <= new Date()) throw invalid('The closing time has already passed. Cancel or reschedule the auction.', 'TOO_LATE');
      const confirmed = (await this.confirmedCounts([a.id], tx)).get(a.id) ?? 0;
      if (confirmed < a.registrationGoal) throw invalid(`The registration goal is not met yet (${confirmed} of ${a.registrationGoal}).`, 'GOAL_NOT_MET');
      await this.tellBidders(tx, a.id, notice('auction.open', { title: a.title, amount: a.startingBid.toString() }));
    });
  }

  /** Notifies everyone approved to bid. */
  private async tellBidders(tx: Prisma.TransactionClient, auctionId: string, message: ReturnType<typeof notice>) {
    const regs = await tx.auctionRegistration.findMany({ where: { auctionId, status: 'APPROVED' }, select: { userId: true } });
    if (regs.length) await tx.notification.createMany({ data: regs.map((r) => ({ userId: r.userId, auctionId, type: 'AUCTION' as const, ...message })) });
  }

  /** Reminds bidders shortly before closing, once per closing time. */
  remindClosingSoon(id: string, now = new Date()) {
    return this.prisma.$transaction(async (tx) => {
      const a = await this.lock(tx, id);
      if (a.status !== 'LIVE' || a.closingSoonAt || a.endsAt <= now) return false;
      await tx.auction.update({ where: { id }, data: { closingSoonAt: now } });
      const minutes = Math.max(1, Math.round((a.endsAt.getTime() - now.getTime()) / 60_000));
      await this.tellBidders(tx, id, a.currentBidAmount
        ? notice('auction.closing', { title: a.title, minutes, amount: a.currentBidAmount.toString() })
        : notice('auction.closingNoBids', { title: a.title, minutes }));
      return true;
    });
  }

  pause(actor: Actor, id: string, reason: string) {
    return this.transition(actor, id, ['LIVE'], 'PAUSED', { pausedAt: new Date() }, 'auction.paused', undefined, { reason });
  }

  resume(actor: Actor, id: string, endsAt?: Date) {
    return this.transition(actor, id, ['PAUSED'], 'LIVE', { pausedAt: null, ...(endsAt ? { endsAt, closingSoonAt: null } : {}) }, 'auction.resumed', async (a) => {
      const end = endsAt ?? a.endsAt;
      if (endsAt && endsAt < a.endsAt) throw invalid('A resumed auction can only be extended, not shortened.', 'VALIDATION_FAILED', { endsAt: ['Choose a later closing time.'] });
      if (end.getTime() - Date.now() < 5 * 60_000) throw invalid('Give bidders at least 5 more minutes: set a later closing time.', 'TOO_LATE', { endsAt: ['At least 5 minutes from now.'] });
    }, { endsAt });
  }

  close(actor: Actor | null, id: string, reason?: string) {
    return this.transition(actor, id, ['LIVE', 'PAUSED'], 'CLOSED', { closedAt: new Date() }, actor ? 'auction.closed' : 'auction.closed_on_schedule', undefined, reason ? { reason } : undefined);
  }

  /** Confirms the highest valid bid as the winner. Disputes must be settled first. */
  async finalize(actor: Actor, id: string) {
    return this.prisma.$transaction(async (tx) => {
      const a = await this.lock(tx, id);
      if (a.status !== 'CLOSED') throw invalid('Close the auction before finalising results.', 'INVALID_STATE');
      const open = await tx.bidDispute.count({ where: { auctionId: id, status: { in: ['OPEN', 'UNDER_REVIEW'] } } });
      if (open) throw invalid(`Resolve the ${open} open dispute${open === 1 ? '' : 's'} before finalising.`, 'OPEN_DISPUTES');
      const pendingVoid = await tx.approvalRequest.count({ where: { type: 'BID_VOID', status: 'PENDING', payload: { path: ['auctionId'], equals: id } } });
      if (pendingVoid) throw invalid('A bid void request is waiting for approval.', 'PENDING_APPROVAL');

      const top = await tx.bid.findFirst({ where: { auctionId: id, void: null }, orderBy: [{ amount: 'desc' }, { sequence: 'asc' }] });
      const updated = await tx.auction.update({
        where: { id },
        data: { status: 'COMPLETED', completedAt: new Date(), finalizedById: actor.id, winnerId: top?.userId ?? null, winningBidId: top?.id ?? null, winningAmount: top?.amount ?? null, version: { increment: 1 } },
      });
      if (top) {
        await tx.auctionRegistration.update({ where: { id: top.registrationId }, data: { outcome: 'WON' } });
        // Only registrants who actually bid lose; approved registrants who never bid keep no outcome.
        const lost = { auctionId: id, status: 'APPROVED' as const, id: { not: top.registrationId }, bids: { some: {} } };
        await tx.auctionRegistration.updateMany({ where: lost, data: { outcome: 'LOST' } });
        await tx.notification.create({ data: { userId: top.userId, auctionId: id, type: 'AUCTION', ...notice('auction.won', { title: a.title, amount: top.amount.toString() }) } });
        const losers = await tx.auctionRegistration.findMany({ where: lost, select: { userId: true } });
        if (losers.length) await tx.notification.createMany({ data: losers.map((l) => ({ userId: l.userId, auctionId: id, type: 'AUCTION' as const, ...notice('auction.lost', { title: a.title }) })) });
      }
      await this.audit.record(actor, { action: 'auction.finalized', entityType: 'Auction', entityId: id, departmentKey: 'AUCTIONS', before: { status: a.status }, after: { status: 'COMPLETED', winnerId: top?.userId ?? null, winningBidId: top?.id ?? null, winningAmount: top?.amount ?? null } }, tx);
      return updated;
    });
  }

  /**
   * Cancels at once when nobody has paid; otherwise files an AUCTION_CANCEL approval request
   * because cancelling triggers refunds for every paid registration.
   */
  async requestCancel(actor: Actor, id: string, reason: string) {
    const a = await this.prisma.auction.findUnique({ where: { id } });
    if (!a) throw notFound('Auction');
    if (['COMPLETED', 'CANCELLED'].includes(a.status)) throw invalid('This auction has already finished.', 'INVALID_STATE');
    const paid = await this.prisma.payment.count({ where: { auctionId: id, status: { not: 'REJECTED' } } });
    if (paid === 0 && a.bidCount === 0) {
      return this.prisma.$transaction(async (tx) => {
        await this.performCancel(tx, id, reason, actor, actor.id);
        return { cancelled: true, approvalRequired: false };
      });
    }
    // Shown to the approver: what approving will pay out, and how.
    const fees = await this.prisma.payment.findMany({ where: { auctionId: id, status: 'APPROVED', category: 'REGISTRATION_FEE' } });
    const refunds = this.refunds.summarizeCancelRefunds(fees);
    const payload = { title: a.title, payments: paid, bids: a.bidCount, ...(refunds.count ? { refunds: describeRefunds(refunds) } : {}) };
    const approval = await this.approvals.request(actor, { type: 'AUCTION_CANCEL', entityType: 'Auction', entityId: id, reason, payload });
    return { cancelled: false, approvalRequired: true, approvalId: approval.id };
  }

  private async performCancel(tx: Prisma.TransactionClient, id: string, reason: string, actor: Actor, requestedById: string, approvalId?: string) {
    const a = await this.lock(tx, id);
    if (['COMPLETED', 'CANCELLED'].includes(a.status)) throw invalid('This auction has already finished.', 'INVALID_STATE');
    await tx.auction.update({ where: { id }, data: { status: 'CANCELLED', cancelledAt: new Date(), cancelReason: reason, version: { increment: 1 } } });
    // Every verified registration fee goes back at once: approving the cancellation approved its refunds.
    // Chapa payments are queued for Chapa (sent after commit); Telebirr ones wait, approved, for finance.
    const approved = await tx.payment.findMany({ where: { auctionId: id, status: 'APPROVED', category: 'REGISTRATION_FEE' } });
    const refunds = await this.refunds.openCancelRefunds(tx, approved, `Auction “${a.title}” was cancelled: ${reason}`, requestedById, actor, approvalId ? { approvalId } : {});
    const regs = await tx.auctionRegistration.findMany({ where: { auctionId: id, status: { notIn: ['WITHDRAWN', 'REJECTED', 'REFUNDED'] } }, select: { userId: true } });
    if (regs.length) {
      await tx.notification.createMany({ data: regs.map((r) => ({ userId: r.userId, auctionId: id, type: 'AUCTION' as const, ...notice('auction.cancelled', { title: a.title }) })) });
    }
    await this.audit.record(actor, { action: 'auction.cancelled', entityType: 'Auction', entityId: id, departmentKey: 'AUCTIONS', before: { status: a.status }, after: { status: 'CANCELLED' }, metadata: { reason, refundsOpened: refunds.count, refunds, requestedById, approvalId } }, tx);
  }

  // ---------------------------------------------------------------- categories

  listCategories() {
    return this.prisma.auctionCategory.findMany({ orderBy: { name: 'asc' }, include: { _count: { select: { auctions: true } } } });
  }

  async createCategory(actor: Actor, dto: CategoryDto) {
    const slug = slugify(dto.name);
    if (await this.prisma.auctionCategory.findFirst({ where: { OR: [{ name: dto.name }, { slug }] } })) throw conflict('That category already exists.', 'DUPLICATE', { name: ['That category already exists.'] });
    return this.prisma.$transaction(async (tx) => {
      const c = await tx.auctionCategory.create({ data: { name: dto.name, slug, description: dto.description ?? null } });
      await this.audit.record(actor, { action: 'category.created', entityType: 'AuctionCategory', entityId: c.id, departmentKey: 'AUCTIONS', after: c }, tx);
      return c;
    });
  }

  async updateCategory(actor: Actor, id: string, dto: CategoryDto) {
    const c = await this.prisma.auctionCategory.findUnique({ where: { id } });
    if (!c) throw notFound('Category');
    const slug = slugify(dto.name);
    if (await this.prisma.auctionCategory.findFirst({ where: { id: { not: id }, OR: [{ name: dto.name }, { slug }] } })) {
      throw conflict('That category already exists.', 'DUPLICATE', { name: ['That category already exists.'] });
    }
    return this.prisma.$transaction(async (tx) => {
      const u = await tx.auctionCategory.update({ where: { id }, data: { name: dto.name, slug: slugify(dto.name), description: dto.description ?? null } });
      await this.audit.record(actor, { action: 'category.updated', entityType: 'AuctionCategory', entityId: id, departmentKey: 'AUCTIONS', before: c, after: u }, tx);
      return u;
    });
  }

  async deleteCategory(actor: Actor, id: string) {
    const c = await this.prisma.auctionCategory.findUnique({ where: { id }, include: { _count: { select: { auctions: true } } } });
    if (!c) throw notFound('Category');
    if (c._count.auctions) throw invalid('Move its auctions to another category first.', 'CATEGORY_IN_USE');
    return this.prisma.$transaction(async (tx) => {
      await tx.auctionCategory.delete({ where: { id } });
      await this.audit.record(actor, { action: 'category.deleted', entityType: 'AuctionCategory', entityId: id, departmentKey: 'AUCTIONS', before: c }, tx);
      return { ok: true };
    });
  }
}

/** One line for the approver, e.g. "4 · 980.00 ETB: 3 sent through Chapa automatically (731.25 ETB), 1 for finance by Telebirr (250.00 ETB)". */
export function describeRefunds(r: CancelRefundSummary): string {
  const parts = [
    r.viaChapa.count ? `${r.viaChapa.count} sent through Chapa automatically (${r.viaChapa.total} ETB)` : '',
    r.byHand.count ? `${r.byHand.count} for finance to send by Telebirr (${r.byHand.total} ETB)` : '',
  ].filter(Boolean);
  return `${r.count} · ${r.total} ETB: ${parts.join(', ')}`;
}
