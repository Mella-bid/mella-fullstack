import { Injectable } from '@nestjs/common';
import { Payment, Prisma, Refund, RefundOrigin, RefundStatus } from '@prisma/client';
import { AccessService } from '../access/access.service';
import { PrismaService } from '../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { ActivityService } from '../activity/activity.service';
import { Actor } from '../common/decorators';
import { RequestContext } from '../common/utils/request-context';
import { conflict, forbid, invalid, notFound, page, statusFilter } from '../common/errors';
import { has, seesWholeQueue } from '../access/access.types';
import { provider } from './providers';
import {
  CompleteRefundDto, RecordTransferDto, RefundApproveDto, RefundListQuery, RefundRequestDto, RefundReviewDto,
} from './dto';
import { notice } from '../notifications/messages';

type Tx = Prisma.TransactionClient;

const INCLUDE = {
  user: { select: { id: true, fullName: true, email: true, phone: true } },
  payment: { select: { id: true, reference: true, category: true, submittedAmount: true, senderPhone: true, transactionDate: true, auction: { select: { id: true, title: true, status: true } } } },
  requestedBy: { select: { id: true, fullName: true } },
  reviewer: { select: { id: true, fullName: true } },
  approver: { select: { id: true, fullName: true } },
  processor: { select: { id: true, fullName: true } },
  completedBy: { select: { id: true, fullName: true } },
} satisfies Prisma.RefundInclude;

/**
 * Manual refunds. Mella never sends money: a refund is a record of a decision and of a transfer a
 * person made in Telebirr. Each step is done by a different person:
 *   request → review (reviewer) → approve/reject (approver ≠ reviewer, ≠ requester)
 *   → transfer + record (processor ≠ approver) → verify & complete (≠ processor).
 */
@Injectable()
export class RefundsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly activity: ActivityService,
    private readonly access: AccessService,
  ) {}

  private event(tx: Tx, refundId: string, actorId: string | null, type: string, from: RefundStatus | null, to: RefundStatus | null, note?: string | null, metadata?: Prisma.InputJsonValue) {
    return tx.refundEvent.create({ data: { refundId, actorId, type, fromStatus: from, toStatus: to, note: note ?? null, metadata } });
  }

  private async hasOpenRefund(db: Tx | PrismaService, paymentId: string) {
    return (await db.refund.count({ where: { paymentId, status: { not: 'REJECTED' } } })) > 0;
  }

  /** Opened by the system (auction cancelled, registration rejected). Returns null if one already exists. */
  async openSystemRefund(tx: Tx, payment: Payment, origin: RefundOrigin, reason: string, requestedById: string) {
    if (payment.status !== 'APPROVED') return null;
    if (await this.hasOpenRefund(tx, payment.id)) return null;
    const r = await tx.refund.create({
      data: {
        paymentId: payment.id, userId: payment.userId, origin, reason, originalReference: payment.reference,
        originalAmount: payment.submittedAmount, requestedAmount: payment.submittedAmount,
        customerPhone: payment.senderPhone, destinationPhone: payment.senderPhone, requestedById,
      },
    });
    await this.event(tx, r.id, requestedById, 'REQUESTED', null, 'REQUESTED', reason, { origin });
    await tx.notification.create({ data: { userId: payment.userId, type: 'REFUND', ...notice('refund.openedSystem', { reason, amount: payment.submittedAmount.toString(), phone: payment.senderPhone }) } });
    return r;
  }

  private async assertRefundable(db: Tx | PrismaService, payment: Payment & { registration: { id: string; status: string } | null; auction: { status: string } | null }) {
    if (payment.status !== 'APPROVED') throw invalid('Only verified payments can be refunded.', 'NOT_REFUNDABLE');
    if (await this.hasOpenRefund(db, payment.id)) throw conflict('A refund for this payment is already open.', 'REFUND_EXISTS');
    if (payment.registrationId && payment.auction?.status !== 'CANCELLED') {
      const bids = await db.bid.count({ where: { registrationId: payment.registrationId } });
      if (bids) throw invalid('You have bid in this auction, so its registration fee cannot be refunded.', 'HAS_BIDS');
    }
  }

  private async create(tx: Tx, payment: Payment, dto: RefundRequestDto, origin: RefundOrigin, requestedById: string) {
    const amount = dto.amount !== undefined ? new Prisma.Decimal(dto.amount) : payment.submittedAmount;
    if (amount.gt(payment.submittedAmount)) throw invalid('A refund cannot be larger than the original payment.', 'VALIDATION_FAILED', { amount: ['Too large.'] });
    const r = await tx.refund.create({
      data: {
        paymentId: payment.id, userId: payment.userId, origin, reason: dto.reason, originalReference: payment.reference,
        originalAmount: payment.submittedAmount, requestedAmount: amount, customerPhone: dto.customerPhone, destinationPhone: dto.destinationPhone, requestedById,
      },
    });
    await this.event(tx, r.id, requestedById, 'REQUESTED', null, 'REQUESTED', dto.reason, { origin, destinationPhone: dto.destinationPhone });
    return r;
  }

  private async loadPaymentFor(tx: Tx, paymentId: string) {
    await tx.$queryRaw`SELECT id FROM "Payment" WHERE id = ${paymentId}::uuid FOR UPDATE`;
    return tx.payment.findUnique({ where: { id: paymentId }, include: { registration: { select: { id: true, status: true } }, auction: { select: { status: true } } } });
  }

  // ---------------------------------------------------------------- customer

  async request(userId: string, dto: RefundRequestDto, ctx: RequestContext) {
    try {
      const r = await this.prisma.$transaction(async (tx) => {
        const p = await this.loadPaymentFor(tx, dto.paymentId);
        if (!p || p.userId !== userId) throw notFound('Payment');
        // The customer proves the request is theirs by repeating the original payment details.
        if (provider(p.provider).normalizeReference(dto.originalReference) !== p.reference) {
          throw invalid('The transaction number does not match the original payment.', 'DETAILS_MISMATCH', { originalReference: ['Does not match the payment.'] });
        }
        if (dto.customerPhone !== p.senderPhone) {
          throw invalid('The phone number does not match the one the payment was made from.', 'DETAILS_MISMATCH', { customerPhone: ['Does not match the payment.'] });
        }
        await this.assertRefundable(tx, p);
        return this.create(tx, p, dto, 'CUSTOMER', userId);
      });
      await this.activity.log(userId, 'REFUND_REQUESTED', ctx, { refundId: r.id });
      return r;
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw conflict('A refund for this payment is already open.', 'REFUND_EXISTS');
      throw e;
    }
  }

  mine(userId: string) {
    return this.prisma.refund.findMany({
      where: { userId }, orderBy: { createdAt: 'desc' },
      select: {
        id: true, status: true, origin: true, reason: true, originalReference: true, originalAmount: true, requestedAmount: true, approvedAmount: true,
        destinationPhone: true, transferReference: true, transferredAt: true, completedAt: true, rejectionReason: true, createdAt: true,
        payment: { select: { id: true, category: true, auction: { select: { id: true, title: true } } } },
      },
    });
  }

  // ---------------------------------------------------------------- staff

  async createForCustomer(actor: Actor, dto: RefundRequestDto) {
    return this.prisma.$transaction(async (tx) => {
      const p = await this.loadPaymentFor(tx, dto.paymentId);
      if (!p) throw notFound('Payment');
      if (p.userId === actor.id) throw forbid('You cannot open a refund for your own payment.', 'SELF_ACTION_FORBIDDEN');
      if (provider(p.provider).normalizeReference(dto.originalReference) !== p.reference) throw invalid('The transaction number does not match the payment.', 'DETAILS_MISMATCH', { originalReference: ['Does not match.'] });
      await this.assertRefundable(tx, p);
      const r = await this.create(tx, p, dto, 'STAFF', actor.id);
      await this.audit.record(actor, { action: 'refund.created', entityType: 'Refund', entityId: r.id, departmentKey: 'REFUNDS', after: r }, tx);
      await tx.notification.create({ data: { userId: p.userId, type: 'REFUND', ...notice('refund.openedStaff', { reference: p.reference }) } });
      return r;
    });
  }

  private mineOnly(actor: Actor): Prisma.RefundWhereInput {
    return { OR: [{ reviewerId: actor.id }, { approverId: actor.id }, { processorId: actor.id }, { completedById: actor.id }] };
  }

  /** Which refunds this staff member may see: the whole queue, or their own plus the steps they can act on. */
  private visibility(actor: Actor): Prisma.RefundWhereInput {
    const mineOnly = this.mineOnly(actor);
    return seesWholeQueue(actor) ? {} : {
      OR: [
        ...(mineOnly.OR as Prisma.RefundWhereInput[]),
        { reviewerId: null, status: 'REQUESTED' },
        ...(has(actor, 'refunds.approve') ? [{ status: 'UNDER_REVIEW' as const, reviewedAt: { not: null } }] : []),
        ...(has(actor, 'refunds.process') ? [{ status: 'APPROVED' as const }] : []),
        ...(has(actor, 'refunds.verify_transfer') ? [{ status: 'PROCESSING' as const, transferRecordedAt: { not: null } }] : []),
      ],
    };
  }

  async list(actor: Actor, q: RefundListQuery) {
    const mineOnly = this.mineOnly(actor);
    const visibility = this.visibility(actor);
    const where: Prisma.RefundWhereInput = {
      AND: [
        visibility,
        q.status ? { status: statusFilter(q.status, RefundStatus) } : {},
        q.mine === 'me' ? mineOnly : {},
        q.q ? { OR: [{ originalReference: { contains: q.q.toUpperCase() } }, { user: { fullName: { contains: q.q, mode: 'insensitive' } } }, { destinationPhone: { contains: q.q } }] } : {},
      ],
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.refund.findMany({ where, include: INCLUDE, orderBy: { createdAt: 'asc' }, skip: (q.page - 1) * q.limit, take: q.limit }),
      this.prisma.refund.count({ where }),
    ]);
    return page(items, total, q.page, q.limit);
  }

  async get(actor: Actor, id: string) {
    const r = await this.prisma.refund.findFirst({ where: { AND: [{ id }, this.visibility(actor)] }, include: { ...INCLUDE, events: { orderBy: { createdAt: 'asc' }, include: { actor: { select: { id: true, fullName: true } } } } } });
    if (!r) throw notFound('Refund');
    return r;
  }

  private async lock(tx: Tx, id: string): Promise<Refund> {
    await tx.$queryRaw`SELECT id FROM "Refund" WHERE id = ${id}::uuid FOR UPDATE`;
    const r = await tx.refund.findUnique({ where: { id } });
    if (!r) throw notFound('Refund');
    return r;
  }

  private notCustomer(actor: Actor, r: Refund) {
    if (r.userId === actor.id) throw forbid('You cannot act on a refund of your own money.', 'SELF_ACTION_FORBIDDEN');
  }

  async startReview(actor: Actor, id: string) {
    return this.prisma.$transaction(async (tx) => {
      const r = await this.lock(tx, id);
      this.notCustomer(actor, r);
      if (r.status !== 'REQUESTED') throw invalid('This refund is not waiting for review.', 'INVALID_STATE');
      if (r.requestedById === actor.id && r.origin === 'STAFF' && (await this.access.strictSeparation(tx))) throw forbid('You opened this refund, so a colleague must review it.', 'SOD_SAME_PERSON');
      const u = await tx.refund.update({ where: { id }, data: { status: 'UNDER_REVIEW', reviewerId: actor.id, reviewStartedAt: new Date() } });
      await this.event(tx, id, actor.id, 'REVIEW_STARTED', 'REQUESTED', 'UNDER_REVIEW');
      await this.audit.record(actor, { action: 'refund.review_started', entityType: 'Refund', entityId: id, departmentKey: 'REFUNDS', before: { status: r.status }, after: { status: u.status } }, tx);
      return u;
    });
  }

  async submitReview(actor: Actor, id: string, dto: RefundReviewDto) {
    return this.prisma.$transaction(async (tx) => {
      const r = await this.lock(tx, id);
      if (r.status !== 'UNDER_REVIEW') throw invalid('This refund is not under review.', 'INVALID_STATE');
      if (r.reviewerId !== actor.id) throw forbid('Only the assigned reviewer can submit the review.', 'NOT_ASSIGNED');
      const recommended = dto.recommendation === 'APPROVE' ? new Prisma.Decimal(dto.recommendedAmount ?? r.requestedAmount.toNumber()) : null;
      if (recommended && recommended.gt(r.originalAmount)) throw invalid('The recommended amount exceeds the original payment.', 'VALIDATION_FAILED', { recommendedAmount: ['Too large.'] });
      const u = await tx.refund.update({ where: { id }, data: { reviewedAt: new Date(), reviewNote: dto.note, recommendedAmount: recommended } });
      await this.event(tx, id, actor.id, 'REVIEW_SUBMITTED', 'UNDER_REVIEW', 'UNDER_REVIEW', dto.note, { recommendation: dto.recommendation, recommendedAmount: recommended?.toString() ?? null });
      await this.audit.record(actor, { action: 'refund.reviewed', entityType: 'Refund', entityId: id, departmentKey: 'REFUNDS', metadata: { recommendation: dto.recommendation, recommendedAmount: recommended, note: dto.note } }, tx);
      return u;
    });
  }

  private async assertApprover(actor: Actor, r: Refund, tx: Tx) {
    this.notCustomer(actor, r);
    if (r.status !== 'UNDER_REVIEW' || !r.reviewedAt) throw invalid('The refund must be reviewed before it is decided.', 'INVALID_STATE');
    if (!(await this.access.strictSeparation(tx))) return;
    if (r.reviewerId === actor.id) throw forbid('You reviewed this refund, so another person must approve or reject it.', 'SOD_SAME_PERSON');
    if (r.requestedById === actor.id) throw forbid('You cannot approve a refund you requested.', 'SOD_SAME_PERSON');
  }

  async approve(actor: Actor, id: string, dto: RefundApproveDto) {
    return this.prisma.$transaction(async (tx) => {
      const r = await this.lock(tx, id);
      await this.assertApprover(actor, r, tx);
      // A registration fee stops being refundable once it was used to bid (unless the auction was cancelled).
      const payment = await tx.payment.findUniqueOrThrow({ where: { id: r.paymentId }, select: { registrationId: true, auction: { select: { status: true } } } });
      if (payment.registrationId && payment.auction?.status !== 'CANCELLED' && (await tx.bid.count({ where: { registrationId: payment.registrationId } }))) {
        throw invalid('The customer has bid with this registration, so its fee cannot be refunded. Reject the refund instead.', 'HAS_BIDS');
      }
      const amount = new Prisma.Decimal(dto.approvedAmount);
      if (amount.gt(r.originalAmount)) throw invalid('The approved amount cannot exceed the original payment.', 'VALIDATION_FAILED', { approvedAmount: [`At most ${r.originalAmount.toString()} ETB.`] });
      const u = await tx.refund.update({ where: { id }, data: { status: 'APPROVED', approverId: actor.id, approvedAt: new Date(), approvedAmount: amount, approvalNote: dto.note } });
      await this.event(tx, id, actor.id, 'APPROVED', 'UNDER_REVIEW', 'APPROVED', dto.note, { approvedAmount: amount.toString() });
      await this.audit.record(actor, { action: 'refund.approved', entityType: 'Refund', entityId: id, departmentKey: 'REFUNDS', before: { status: r.status }, after: { status: 'APPROVED', approvedAmount: amount }, metadata: { note: dto.note } }, tx);
      await tx.notification.create({ data: { userId: r.userId, type: 'REFUND', ...notice('refund.approved', { amount: amount.toString(), phone: r.destinationPhone }) } });
      return u;
    });
  }

  async reject(actor: Actor, id: string, reason: string) {
    return this.prisma.$transaction(async (tx) => {
      const r = await this.lock(tx, id);
      await this.assertApprover(actor, r, tx);
      const u = await tx.refund.update({ where: { id }, data: { status: 'REJECTED', approverId: actor.id, approvedAt: new Date(), rejectionReason: reason } });
      await this.event(tx, id, actor.id, 'REJECTED', 'UNDER_REVIEW', 'REJECTED', reason);
      await this.audit.record(actor, { action: 'refund.rejected', entityType: 'Refund', entityId: id, departmentKey: 'REFUNDS', before: { status: r.status }, after: { status: 'REJECTED' }, metadata: { reason } }, tx);
      await tx.notification.create({ data: { userId: r.userId, type: 'REFUND', ...notice('refund.rejected', { reason }) } });
      return u;
    });
  }

  async startProcessing(actor: Actor, id: string) {
    return this.prisma.$transaction(async (tx) => {
      const r = await this.lock(tx, id);
      this.notCustomer(actor, r);
      if (r.status !== 'APPROVED') throw invalid('Only approved refunds can be processed.', 'INVALID_STATE');
      if (await this.access.strictSeparation(tx)) {
        if (r.approverId === actor.id) throw forbid('You approved this refund, so another person must transfer it.', 'SOD_SAME_PERSON');
        if (r.requestedById === actor.id) throw forbid('You requested this refund, so another person must transfer it.', 'SOD_SAME_PERSON');
      }
      const u = await tx.refund.update({ where: { id }, data: { status: 'PROCESSING', processorId: actor.id, processingStartedAt: new Date() } });
      await this.event(tx, id, actor.id, 'PROCESSING_STARTED', 'APPROVED', 'PROCESSING');
      await this.audit.record(actor, { action: 'refund.processing_started', entityType: 'Refund', entityId: id, departmentKey: 'FINANCE', before: { status: r.status }, after: { status: 'PROCESSING' } }, tx);
      return u;
    });
  }

  /** The processor records the Telebirr transfer they made by hand. The refund is NOT complete yet. */
  async recordTransfer(actor: Actor, id: string, dto: RecordTransferDto) {
    if (dto.transferredAt.getTime() > Date.now() + 5 * 60_000) throw invalid('The transfer date cannot be in the future.', 'VALIDATION_FAILED', { transferredAt: ['Cannot be in the future.'] });
    const reference = provider().normalizeReference(dto.transferReference);
    try {
      return await this.prisma.$transaction(async (tx) => {
        const r = await this.lock(tx, id);
        if (r.status !== 'PROCESSING') throw invalid('Start processing this refund first.', 'INVALID_STATE');
        if (r.processorId !== actor.id) throw forbid('Only the person processing this refund can record its transfer.', 'NOT_ASSIGNED');
        if (r.transferRecordedAt) throw invalid('The transfer was already recorded.', 'ALREADY_RECORDED');
        if (await tx.payment.findFirst({ where: { reference }, select: { id: true } })) throw conflict('That reference belongs to an incoming payment, not a refund transfer.', 'DUPLICATE_REFERENCE', { transferReference: ['Already used.'] });
        if (dto.transferredAt < (r.approvedAt ?? r.createdAt)) throw invalid('The transfer cannot be dated before the refund was approved.', 'VALIDATION_FAILED', { transferredAt: ['Before the approval.'] });
        const changedDestination = dto.destinationPhone !== r.destinationPhone;
        if (changedDestination && !dto.note?.trim()) throw invalid('Explain why the refund went to a different phone number.', 'VALIDATION_FAILED', { note: ['Required when the destination changes.'] });
        const u = await tx.refund.update({ where: { id }, data: { transferReference: reference, destinationPhone: dto.destinationPhone, transferredAt: dto.transferredAt, transferRecordedAt: new Date() } });
        await this.event(tx, id, actor.id, 'TRANSFER_RECORDED', 'PROCESSING', 'PROCESSING', dto.note, { transferReference: reference, destinationPhone: dto.destinationPhone, previousDestination: changedDestination ? r.destinationPhone : undefined } as any);
        await this.audit.record(actor, { action: 'refund.transfer_recorded', entityType: 'Refund', entityId: id, departmentKey: 'FINANCE', after: { transferReference: reference, destinationPhone: dto.destinationPhone, transferredAt: dto.transferredAt }, metadata: { note: dto.note } }, tx);
        return u;
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw conflict('That transfer reference is already recorded on another refund.', 'DUPLICATE_REFERENCE', { transferReference: ['Already used.'] });
      throw e;
    }
  }

  /** A second person confirms the transfer appears in Mella's Telebirr statement. Only then is it COMPLETED. */
  async complete(actor: Actor, id: string, dto: CompleteRefundDto) {
    return this.prisma.$transaction(async (tx) => {
      const r = await this.lock(tx, id);
      this.notCustomer(actor, r);
      if (r.status !== 'PROCESSING' || !r.transferRecordedAt) throw invalid('Record the Telebirr transfer before completing the refund.', 'INVALID_STATE');
      if (r.processorId === actor.id && (await this.access.strictSeparation(tx))) throw forbid('You made this transfer, so another person must confirm it.', 'SOD_SAME_PERSON');
      const u = await tx.refund.update({ where: { id }, data: { status: 'COMPLETED', completedById: actor.id, completedAt: new Date() } });
      await this.event(tx, id, actor.id, 'COMPLETED', 'PROCESSING', 'COMPLETED', dto.note, { transferConfirmed: true });
      const payment = await tx.payment.findUniqueOrThrow({ where: { id: r.paymentId } });
      if (payment.registrationId) await tx.auctionRegistration.update({ where: { id: payment.registrationId }, data: { status: 'REFUNDED' } });
      await this.audit.record(actor, { action: 'refund.completed', entityType: 'Refund', entityId: id, departmentKey: 'REFUNDS', before: { status: r.status }, after: { status: 'COMPLETED' }, metadata: { note: dto.note, transferReference: r.transferReference } }, tx);
      await tx.notification.create({ data: { userId: r.userId, type: 'REFUND', ...notice('refund.sent', { amount: r.approvedAmount?.toString(), phone: r.destinationPhone, reference: r.transferReference }) } });
      return u;
    });
  }
}
