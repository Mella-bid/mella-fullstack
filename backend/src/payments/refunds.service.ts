import { randomUUID } from 'crypto';
import { Injectable, Logger } from '@nestjs/common';
import { Payment, Prisma, Refund, RefundOrigin, RefundStatus } from '@prisma/client';
import { AccessService } from '../access/access.service';
import { PrismaService } from '../database/prisma.service';
import { AuditEntry, AuditService } from '../audit/audit.service';
import { ActivityService } from '../activity/activity.service';
import { Actor } from '../common/decorators';
import { RequestContext } from '../common/utils/request-context';
import { conflict, forbid, invalid, notFound, page, statusFilter } from '../common/errors';
import { has, seesWholeQueue } from '../access/access.types';
import { provider } from './providers';
import { ChapaBusy, ChapaClient, ChapaError, ChapaRefund, ChapaRefused, newChapaRefundKey } from './chapa.client';
import {
  CompleteRefundDto, RecordTransferDto, RefundApproveDto, RefundListQuery, RefundRequestDto, RefundReviewDto, StartRefundProcessingDto,
} from './dto';
import { notice } from '../notifications/messages';

type Tx = Prisma.TransactionClient;

/** Chapa's "Refund amount exceeds available balance. Available: 4875, Requested: 5000" (cents), in birr. */
export function readableRefusal(message: string): string {
  const m = /exceeds available balance.*?Available:\s*(\d+).*?Requested:\s*(\d+)/i.exec(message);
  if (!m) return message;
  const [available, requested] = [Number(m[1]) / 100, Number(m[2]) / 100];
  return `Chapa can return at most ${available.toFixed(2)} ETB of this payment (it keeps its transaction fee), but ${requested.toFixed(2)} ETB was asked. Pay it by hand instead, or refund ${available.toFixed(2)} ETB.`;
}

/** How long to wait before asking Chapa again about a refund it is still sending. */
export const CHAPA_RECHECK_MS = 2 * 60_000;

/**
 * Refunds of an online payment that keep Chapa's fee (Chapa refuses to return more than Mella received):
 * those the customer asks for, and those of a cancelled auction. Staff-opened refunds stay in full.
 */
const keepsChapaFee = (origin: RefundOrigin) => origin === 'CUSTOMER' || origin === 'AUCTION_CANCELLED';

/** What one `settleChapa` call did, for the refund queue: `busy` means Chapa asked us to slow down. */
export interface ChapaStep {
  outcome: 'skipped' | 'pending' | 'completed' | 'failed' | 'unknown' | 'busy';
  retryAfterMs?: number;
}

/** What the refunds of a cancelled auction come to: shown on the approval request and kept in the audit log. */
export interface CancelRefundSummary {
  count: number;
  total: string;
  viaChapa: { count: number; total: string };
  byHand: { count: number; total: string };
  /** Left for the normal review: the person approving the cancellation paid this fee themselves. */
  forReview: number;
}

const APPROVED_WITH_CANCEL = 'Approved with the auction’s cancellation.';

const INCLUDE = {
  user: { select: { id: true, fullName: true, email: true, phone: true } },
  payment: { select: { id: true, reference: true, provider: true, paymentMethod: true, category: true, submittedAmount: true, senderPhone: true, transactionDate: true, auction: { select: { id: true, title: true, status: true } } } },
  requestedBy: { select: { id: true, fullName: true } },
  reviewer: { select: { id: true, fullName: true } },
  approver: { select: { id: true, fullName: true } },
  processor: { select: { id: true, fullName: true } },
  completedBy: { select: { id: true, fullName: true } },
} satisfies Prisma.RefundInclude;

/**
 * Refunds. Each step is done by a different person:
 *   request → review (reviewer) → approve/reject (approver ≠ reviewer, ≠ requester) → process (≠ approver).
 * Processing then goes one of two ways:
 *  - MANUAL (Telebirr): the processor transfers by hand and records it; a colleague verifies and completes it.
 *  - CHAPA (payments made through Chapa): Mella asks Chapa to send the money back. Only Chapa's refund
 *    verify API completes it (checked on start, on Chapa's webhook and by the payments sweep). If Chapa
 *    refuses, the refund returns to APPROVED with Chapa's reason, to retry or to pay by hand.
 */
@Injectable()
export class RefundsService {
  private readonly logger = new Logger('Refunds');

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly activity: ActivityService,
    private readonly access: AccessService,
    private readonly chapa: ChapaClient,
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
    const key = payment.provider === 'CHAPA' ? 'refund.openedSystemChapa' : 'refund.openedSystem';
    await tx.notification.create({ data: { userId: payment.userId, type: 'REFUND', ...notice(key, { reason, amount: payment.submittedAmount.toString(), phone: payment.senderPhone }) } });
    return r;
  }

  // ---------------------------------------------------------------- cancelled auctions

  /** What a cancelled auction refunds for one verified payment, and whether Chapa sends it. */
  private cancelRefundPlan(p: Payment) {
    // Chapa never returns its own fee. A fee not stored yet is taken off just before Chapa is asked (`capToChapaLimit`).
    const fee = p.provider === 'CHAPA' && p.providerFee ? p.providerFee : new Prisma.Decimal(0);
    return { amount: p.submittedAmount.minus(fee), fee, viaChapa: p.provider === 'CHAPA' && this.chapa.enabled };
  }

  /** How many refunds cancelling would send, and how much, through Chapa and by hand. */
  summarizeCancelRefunds(payments: Payment[], approverId?: string): CancelRefundSummary {
    const zero = new Prisma.Decimal(0);
    let [total, chapaTotal, handTotal] = [zero, zero, zero];
    let [chapaCount, handCount, forReview] = [0, 0, 0];
    for (const p of payments) {
      if (p.status !== 'APPROVED') continue;
      const { amount, viaChapa } = this.cancelRefundPlan(p);
      total = total.plus(amount);
      if (approverId && p.userId === approverId) forReview++;
      else if (viaChapa) [chapaCount, chapaTotal] = [chapaCount + 1, chapaTotal.plus(amount)];
      else [handCount, handTotal] = [handCount + 1, handTotal.plus(amount)];
    }
    return {
      count: chapaCount + handCount + forReview, total: total.toFixed(2),
      viaChapa: { count: chapaCount, total: chapaTotal.toFixed(2) }, byHand: { count: handCount, total: handTotal.toFixed(2) }, forReview,
    };
  }

  /**
   * Refunds every verified fee of a cancelled auction, inside the cancellation's transaction. The
   * cancellation was itself approved, so its refunds need no review or approval of their own:
   *  - paid through Chapa: queued for Chapa at once (PROCESSING, not sent yet). The refund queue sends
   *    them after the commit, at a steady pace; nothing here calls Chapa.
   *  - paid by Telebirr (or Chapa switched off): APPROVED, for finance to transfer by hand.
   * `approver` is who approved the cancellation (null: approved earlier, e.g. a fee verified after the
   * cancellation). A refund of the approver's own fee is left REQUESTED for the normal review.
   * Inserted in bulk, so a cancellation with hundreds of bidders stays one short transaction.
   */
  async openCancelRefunds(tx: Tx, payments: Payment[], reason: string, requestedById: string, approver: Actor | null, metadata: Record<string, string> = {}): Promise<CancelRefundSummary> {
    const verified = payments.filter((p) => p.status === 'APPROVED');
    const open = verified.length
      ? new Set((await tx.refund.findMany({ where: { paymentId: { in: verified.map((p) => p.id) }, status: { not: 'REJECTED' } }, select: { paymentId: true } })).map((r) => r.paymentId))
      : new Set<string>();
    const due = verified.filter((p) => !open.has(p.id));
    const summary = this.summarizeCancelRefunds(due, approver?.id);
    if (!due.length) return summary;

    const now = new Date();
    const at = (ms: number) => new Date(now.getTime() + ms); // keeps each refund's events in order
    const refunds: Prisma.RefundCreateManyInput[] = [];
    const events: Prisma.RefundEventCreateManyInput[] = [];
    const notes: Prisma.NotificationCreateManyInput[] = [];
    const audits: AuditEntry[] = [];
    for (const p of due) {
      const id = randomUUID();
      const { amount, fee, viaChapa } = this.cancelRefundPlan(p);
      const auto = p.userId !== approver?.id;
      const providerKey = auto && viaChapa ? newChapaRefundKey() : null;
      const status: RefundStatus = !auto ? 'REQUESTED' : providerKey ? 'PROCESSING' : 'APPROVED';
      refunds.push({
        id, paymentId: p.id, userId: p.userId, origin: 'AUCTION_CANCELLED', reason, status, originalReference: p.reference,
        originalAmount: p.submittedAmount, requestedAmount: amount, customerPhone: p.senderPhone, destinationPhone: p.senderPhone, requestedById,
        ...(auto ? { approverId: approver?.id ?? null, approvedAt: now, approvedAmount: amount, approvalNote: APPROVED_WITH_CANCEL } : {}),
        ...(providerKey ? { method: 'CHAPA' as const, providerKey, processingStartedAt: now } : {}),
      });
      events.push({ refundId: id, actorId: requestedById, type: 'REQUESTED', toStatus: 'REQUESTED', note: reason, metadata: { origin: 'AUCTION_CANCELLED' }, createdAt: now });
      if (auto) {
        events.push({ refundId: id, actorId: approver?.id ?? null, type: 'APPROVED', fromStatus: 'REQUESTED', toStatus: 'APPROVED', note: APPROVED_WITH_CANCEL, metadata: { approvedAmount: amount.toString(), automatic: true, ...metadata }, createdAt: at(1) });
        audits.push({ action: 'refund.approved', entityType: 'Refund', entityId: id, departmentKey: 'REFUNDS', after: { status, approvedAmount: amount, method: providerKey ? 'CHAPA' : 'MANUAL' }, metadata: { automatic: true, origin: 'AUCTION_CANCELLED', paymentId: p.id, ...metadata } });
      }
      if (providerKey) {
        events.push({ refundId: id, actorId: null, type: 'PROCESSING_STARTED', fromStatus: 'APPROVED', toStatus: 'PROCESSING', note: 'Queued to be sent through Chapa.', metadata: { method: 'CHAPA', providerKey, queued: true }, createdAt: at(2) });
      }
      const key = !auto ? (p.provider === 'CHAPA' ? 'refund.openedSystemChapa' : 'refund.openedSystem')
        : providerKey ? (fee.gt(0) ? 'refund.cancelledChapaFee' : 'refund.cancelledChapa')
        : 'refund.cancelledTelebirr';
      notes.push({ userId: p.userId, type: 'REFUND', ...notice(key, { reason, amount: amount.toFixed(2), fee: fee.toFixed(2), phone: p.senderPhone }) });
    }
    await tx.refund.createMany({ data: refunds });
    await tx.refundEvent.createMany({ data: events });
    await tx.notification.createMany({ data: notes });
    if (audits.length) await this.audit.recordMany(approver, audits, tx);
    return summary;
  }

  private async assertRefundable(db: Tx | PrismaService, payment: Payment & { registration: { id: string; status: string } | null; auction: { status: string } | null }) {
    if (payment.status !== 'APPROVED') throw invalid('Only verified payments can be refunded.', 'NOT_REFUNDABLE');
    if (await this.hasOpenRefund(db, payment.id)) throw conflict('A refund for this payment is already open.', 'REFUND_EXISTS');
    if (payment.registrationId && payment.auction?.status !== 'CANCELLED') {
      const bids = await db.bid.count({ where: { registrationId: payment.registrationId } });
      if (bids) throw invalid('You have bid in this auction, so its registration fee cannot be refunded.', 'HAS_BIDS');
    }
  }

  /** A Chapa refund goes back the way the money came; a Telebirr one needs both phone numbers. */
  private phones(payment: Payment, dto: RefundRequestDto) {
    if (payment.provider === 'CHAPA') return { customerPhone: payment.senderPhone, destinationPhone: payment.senderPhone };
    const missing: Record<string, string[]> = {};
    if (!dto.customerPhone) missing.customerPhone = ['Required.'];
    if (!dto.destinationPhone) missing.destinationPhone = ['Required.'];
    if (Object.keys(missing).length) throw invalid('Enter the phone numbers for this Telebirr refund.', 'VALIDATION_FAILED', missing);
    return { customerPhone: dto.customerPhone!, destinationPhone: dto.destinationPhone! };
  }

  /**
   * The most a refund of this payment may be. For an online payment the customer asked to refund, or
   * one of a cancelled auction, Chapa's fee is not refunded: Chapa returns at most what Mella received.
   * Other refunds Mella opens itself (registration not approved, staff) are for the full amount.
   */
  private async refundLimit(db: Tx | PrismaService, payment: Payment, origin: RefundOrigin): Promise<Prisma.Decimal> {
    if (payment.provider !== 'CHAPA' || !keepsChapaFee(origin)) return payment.submittedAmount;
    return payment.submittedAmount.minus(await this.chapaFee(db, payment));
  }

  /** Chapa's fee taken out of Mella's share; asked from Chapa (and kept) for payments confirmed before it was stored. */
  private async chapaFee(db: Tx | PrismaService, payment: Payment): Promise<Prisma.Decimal> {
    if (payment.providerFee) return payment.providerFee;
    if (!this.chapa.enabled) throw invalid('Chapa’s fee for this payment is not known yet. Please try again later.', 'PAYMENT_PROVIDER_UNAVAILABLE');
    let v;
    try {
      v = await this.chapa.verify(payment.reference);
    } catch {
      throw invalid('Chapa’s fee for this payment is not known yet. Please try again later.', 'PAYMENT_PROVIDER_UNAVAILABLE');
    }
    const gross = new Prisma.Decimal(v.amount ?? '0');
    const fee = new Prisma.Decimal(v.fee ?? '0');
    const mellaFee = v.status === 'success' && gross.eq(payment.submittedAmount) ? fee : new Prisma.Decimal(0);
    await db.payment.update({ where: { id: payment.id }, data: { providerFee: mellaFee } });
    return mellaFee;
  }

  private tooLarge(limit: Prisma.Decimal, original: Prisma.Decimal, field: string) {
    const fee = original.minus(limit);
    return invalid(
      fee.gt(0) ? `A refund of this payment is at most ${limit.toFixed(2)} ETB: Chapa’s transaction fee (${fee.toFixed(2)} ETB) is not refunded.` : 'A refund cannot be larger than the original payment.',
      'VALIDATION_FAILED', { [field]: [`At most ${limit.toFixed(2)} ETB.`] },
    );
  }

  private async create(tx: Tx, payment: Payment, dto: RefundRequestDto, origin: RefundOrigin, requestedById: string) {
    const { customerPhone, destinationPhone } = this.phones(payment, dto);
    const limit = await this.refundLimit(tx, payment, origin);
    const amount = dto.amount !== undefined ? new Prisma.Decimal(dto.amount) : limit;
    if (amount.gt(limit)) throw this.tooLarge(limit, payment.submittedAmount, 'amount');
    const r = await tx.refund.create({
      data: {
        paymentId: payment.id, userId: payment.userId, origin, reason: dto.reason, originalReference: payment.reference,
        originalAmount: payment.submittedAmount, requestedAmount: amount, customerPhone, destinationPhone, requestedById,
      },
    });
    await this.event(tx, r.id, requestedById, 'REQUESTED', null, 'REQUESTED', dto.reason, { origin, destinationPhone, provider: payment.provider });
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
        if (p.provider !== 'CHAPA' && dto.customerPhone && dto.customerPhone !== p.senderPhone) {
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
        method: true, payment: { select: { id: true, category: true, provider: true, auction: { select: { id: true, title: true } } } },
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
    const payment = await this.prisma.payment.findUniqueOrThrow({ where: { id: r.paymentId }, select: { provider: true, submittedAmount: true, providerFee: true } });
    const fee = payment.provider === 'CHAPA' && keepsChapaFee(r.origin) ? payment.providerFee : new Prisma.Decimal(0);
    // The most this refund may be (null while Chapa's fee is not known yet).
    return { ...r, refundableAmount: fee ? payment.submittedAmount.minus(fee) : null };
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
      if (recommended) {
        const payment = await tx.payment.findUniqueOrThrow({ where: { id: r.paymentId } });
        const limit = await this.refundLimit(tx, payment, r.origin);
        if (recommended.gt(limit)) throw this.tooLarge(limit, r.originalAmount, 'recommendedAmount');
      }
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
      const payment = await tx.payment.findUniqueOrThrow({ where: { id: r.paymentId }, include: { auction: { select: { status: true } } } });
      if (payment.registrationId && payment.auction?.status !== 'CANCELLED' && (await tx.bid.count({ where: { registrationId: payment.registrationId } }))) {
        throw invalid('The customer has bid with this registration, so its fee cannot be refunded. Reject the refund instead.', 'HAS_BIDS');
      }
      const amount = new Prisma.Decimal(dto.approvedAmount);
      const limit = await this.refundLimit(tx, payment, r.origin);
      if (amount.gt(limit)) throw this.tooLarge(limit, r.originalAmount, 'approvedAmount');
      const u = await tx.refund.update({ where: { id }, data: { status: 'APPROVED', approverId: actor.id, approvedAt: new Date(), approvedAmount: amount, approvalNote: dto.note } });
      await this.event(tx, id, actor.id, 'APPROVED', 'UNDER_REVIEW', 'APPROVED', dto.note, { approvedAmount: amount.toString() });
      await this.audit.record(actor, { action: 'refund.approved', entityType: 'Refund', entityId: id, departmentKey: 'REFUNDS', before: { status: r.status }, after: { status: 'APPROVED', approvedAmount: amount }, metadata: { note: dto.note } }, tx);
      const viaChapa = (await tx.payment.findUniqueOrThrow({ where: { id: r.paymentId }, select: { provider: true } })).provider === 'CHAPA' && this.chapa.enabled;
      await tx.notification.create({ data: { userId: r.userId, type: 'REFUND', ...notice(viaChapa ? 'refund.approvedChapa' : 'refund.approved', { amount: amount.toString(), phone: r.destinationPhone }) } });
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

  async startProcessing(actor: Actor, id: string, dto: StartRefundProcessingDto = {}) {
    const started = await this.prisma.$transaction(async (tx) => {
      const r = await this.lock(tx, id);
      this.notCustomer(actor, r);
      if (r.status !== 'APPROVED') throw invalid('Only approved refunds can be processed.', 'INVALID_STATE');
      if (await this.access.strictSeparation(tx)) {
        if (r.approverId === actor.id) throw forbid('You approved this refund, so another person must transfer it.', 'SOD_SAME_PERSON');
        if (r.requestedById === actor.id) throw forbid('You requested this refund, so another person must transfer it.', 'SOD_SAME_PERSON');
      }
      const payment = await tx.payment.findUniqueOrThrow({ where: { id: r.paymentId } });
      const method = dto.method ?? (payment.provider === 'CHAPA' ? 'CHAPA' : 'MANUAL');
      if (method === 'CHAPA') {
        if (payment.provider !== 'CHAPA') throw invalid('Only payments made through Chapa can be refunded through Chapa.', 'NOT_CHAPA');
        if (!this.chapa.enabled) throw invalid('Chapa is not available right now. Refund this payment by hand instead.', 'CHAPA_DISABLED');
      }
      // Approved before Chapa's fee was taken off: a customer's refund is what Mella received, no more.
      const limit = method === 'CHAPA' ? await this.refundLimit(tx, payment, r.origin) : null;
      if (limit && r.approvedAmount?.gt(limit)) {
        await tx.refund.update({ where: { id }, data: { approvedAmount: limit } });
        await this.event(tx, id, actor.id, 'AMOUNT_ADJUSTED', 'APPROVED', 'APPROVED', `Chapa’s transaction fee (${r.approvedAmount.minus(limit).toFixed(2)} ETB) is not refunded.`, { from: r.approvedAmount.toString(), to: limit.toString() });
      }
      const providerKey = method === 'CHAPA' ? newChapaRefundKey() : null;
      const u = await tx.refund.update({
        where: { id },
        data: { status: 'PROCESSING', processorId: actor.id, processingStartedAt: new Date(), method, providerKey, providerRef: null, providerStatus: null, providerCheckedAt: null },
      });
      await this.event(tx, id, actor.id, 'PROCESSING_STARTED', 'APPROVED', 'PROCESSING', null, { method, providerKey });
      await this.audit.record(actor, { action: 'refund.processing_started', entityType: 'Refund', entityId: id, departmentKey: 'FINANCE', before: { status: r.status }, after: { status: 'PROCESSING', method } }, tx);
      return u;
    });
    if (started.method !== 'CHAPA') return started;
    // Committed first, so a crash or timeout here is safe: the sweep sends it again with the same key.
    await this.settleChapa(id);
    return this.prisma.refund.findUniqueOrThrow({ where: { id } });
  }

  // ---------------------------------------------------------------- Chapa

  /**
   * Moves a Chapa refund forward: sends it to Chapa if Chapa has not got it yet, otherwise asks Chapa
   * how it went. Safe to call any number of times, from anywhere, even at the same moment: only
   * Chapa's answers decide, and only one caller at a time may send (the claim below).
   */
  async settleChapa(id: string): Promise<ChapaStep> {
    const r = await this.prisma.refund.findUnique({ where: { id }, include: { payment: { select: { reference: true, providerRef: true } } } });
    if (!r || r.status !== 'PROCESSING' || r.method !== 'CHAPA' || !r.providerKey || !this.chapa.enabled) return { outcome: 'skipped' };
    const key = r.providerKey;
    let outcome: ChapaRefund | null;
    try {
      if (r.providerRef) {
        outcome = await this.chapa.verifyRefund(r.providerRef);
      } else {
        // Claim this attempt (compare-and-set on the last attempt's time): if another worker, the sweep or
        // a webhook got here first, it is sending this refund and we stop. A claimed attempt that never
        // finishes (crash, restart) is picked up after CHAPA_RECHECK_MS and looked up at Chapa first.
        const claim = await this.prisma.refund.updateMany({
          where: { id, status: 'PROCESSING', providerKey: key, providerRef: null, providerCheckedAt: r.providerCheckedAt },
          data: { providerCheckedAt: new Date() },
        });
        if (!claim.count) return { outcome: 'skipped' };
        const paymentRef = r.payment.providerRef ?? (await this.chapa.verify(r.payment.reference)).reference;
        if (!paymentRef) {
          await this.chapaFailed(id, key, 'Chapa has no record of the original payment.', 'NO_PAYMENT_REFERENCE');
          return { outcome: 'failed' };
        }
        // The amount is settled before the first attempt and never changes after it (`landedAttempt` matches on it).
        const amount = (r.providerCheckedAt ? r.approvedAmount ?? r.requestedAmount : await this.capToChapaLimit(r)).toFixed(2);
        // An earlier attempt got no answer: Chapa may have it. Look before sending again.
        outcome = r.providerCheckedAt ? await this.landedAttempt(r.id, r.paymentId, paymentRef, amount, r.processingStartedAt ?? r.updatedAt) : null;
        outcome ??= await this.chapa.refund({ paymentReference: paymentRef, amount, reason: r.reason, key });
      }
    } catch (e) {
      if (e instanceof ChapaRefused) {
        await this.chapaFailed(id, key, readableRefusal(e.message), e.code);
        return { outcome: 'failed' };
      }
      if (!(e instanceof ChapaError)) throw e;
      // Unknown outcome (or Chapa asked us to slow down): ask again later with the same key (Chapa will not refund twice).
      this.logger.warn({ message: e instanceof ChapaBusy ? 'chapa refund waits: chapa is busy' : 'chapa refund check failed', refundId: id, error: e.message });
      await this.prisma.refund.updateMany({ where: { id, providerKey: key }, data: { providerCheckedAt: new Date() } });
      return e instanceof ChapaBusy ? { outcome: 'busy', retryAfterMs: e.retryAfterMs } : { outcome: 'unknown' };
    }
    if (!outcome) {
      await this.prisma.refund.updateMany({ where: { id, providerKey: key }, data: { providerCheckedAt: new Date() } });
      return { outcome: 'unknown' };
    }
    if (outcome.status === 'failed') {
      await this.chapaFailed(id, key, outcome.reason ?? `Chapa marked the refund ${outcome.chapaStatus ?? 'failed'}.`, outcome.chapaStatus, outcome.reference);
      return { outcome: 'failed' };
    }
    if (outcome.status === 'pending') {
      await this.prisma.$transaction(async (tx) => {
        const cur = await this.lock(tx, id);
        if (cur.status !== 'PROCESSING' || cur.providerKey !== key) return;
        await tx.refund.update({ where: { id }, data: { providerRef: outcome.reference ?? cur.providerRef, providerStatus: outcome.chapaStatus ?? 'PENDING', providerCheckedAt: new Date() } });
        if (!cur.providerRef && outcome.reference) await this.event(tx, id, null, 'CHAPA_REFUND_SENT', 'PROCESSING', 'PROCESSING', null, { providerRef: outcome.reference, providerKey: key, chapaStatus: outcome.chapaStatus ?? null });
      });
      return { outcome: 'pending' };
    }
    await this.chapaSucceeded(id, key, outcome);
    return { outcome: 'completed' };
  }

  /**
   * Before the first attempt of a queued refund: Chapa refuses more than Mella received, so a refund
   * approved before Chapa's fee was known is lowered to it (recorded on the refund). Throws ChapaError
   * when the fee cannot be learnt from Chapa yet, so the attempt is simply tried again later.
   */
  private async capToChapaLimit(r: Refund): Promise<Prisma.Decimal> {
    const amount = r.approvedAmount ?? r.requestedAmount;
    if (!keepsChapaFee(r.origin)) return amount;
    const payment = await this.prisma.payment.findUniqueOrThrow({ where: { id: r.paymentId } });
    let limit: Prisma.Decimal;
    try {
      limit = await this.refundLimit(this.prisma, payment, r.origin);
    } catch {
      throw new ChapaError('Chapa’s fee for this payment is not known yet');
    }
    if (amount.lte(limit)) return amount;
    await this.prisma.$transaction(async (tx) => {
      await tx.refund.update({ where: { id: r.id }, data: { approvedAmount: limit } });
      await this.event(tx, r.id, null, 'AMOUNT_ADJUSTED', 'PROCESSING', 'PROCESSING', `Chapa’s transaction fee (${amount.minus(limit).toFixed(2)} ETB) is not refunded.`, { from: amount.toString(), to: limit.toString() });
    });
    return limit;
  }

  /**
   * Finds the refund an unanswered attempt created at Chapa: same payment, same amount, created since
   * this attempt started, not failed, and not already linked to another Mella refund. Mella keeps at
   * most one open refund per payment, so such a refund can only be this one.
   */
  private async landedAttempt(id: string, paymentId: string, paymentRef: string, amount: string, startedAt: Date): Promise<ChapaRefund | null> {
    const since = new Date(startedAt.getTime() - 60_000);
    const linked = new Set((await this.prisma.refund.findMany({ where: { paymentId, providerRef: { not: null }, NOT: { id } }, select: { providerRef: true } })).map((x) => x.providerRef));
    const candidates = (await this.chapa.findRefunds(paymentRef, since))
      .filter((x) => x.reference && !linked.has(x.reference) && x.status !== 'failed' && (!x.amount || new Prisma.Decimal(x.amount).eq(amount)));
    if (candidates.length > 1) this.logger.error({ message: 'several unlinked Chapa refunds match one Mella refund', refundId: id, references: candidates.map((c) => c.reference) });
    return candidates.at(-1) ?? null;
  }

  private async chapaSucceeded(id: string, key: string, v: ChapaRefund) {
    await this.prisma.$transaction(async (tx) => {
      const r = await this.lock(tx, id);
      if (r.status !== 'PROCESSING' || r.providerKey !== key) return;
      const amount = r.approvedAmount ?? r.requestedAmount;
      const now = new Date();
      const reference = v.reference ?? r.providerRef ?? key;
      const u = await tx.refund.update({
        where: { id },
        data: {
          status: 'COMPLETED', completedAt: now, providerRef: reference, providerStatus: v.chapaStatus ?? 'SUCCESS', providerCheckedAt: now,
          transferReference: reference, transferredAt: v.processedAt ?? now, transferRecordedAt: now,
        },
      });
      const mismatch = v.amount && !new Prisma.Decimal(v.amount).eq(amount) ? { chapaAmount: v.amount, approvedAmount: amount.toString() } : {};
      await this.event(tx, id, null, 'COMPLETED', 'PROCESSING', 'COMPLETED', 'Chapa confirmed the refund.', { providerRef: reference, providerKey: key, chapaStatus: v.chapaStatus ?? null, ...mismatch });
      if (Object.keys(mismatch).length) this.logger.error({ message: 'chapa refunded a different amount', refundId: id, ...mismatch });
      const payment = await tx.payment.findUniqueOrThrow({ where: { id: r.paymentId } });
      if (payment.registrationId) await tx.auctionRegistration.update({ where: { id: payment.registrationId }, data: { status: 'REFUNDED' } });
      await this.audit.record(null, { action: 'refund.completed', entityType: 'Refund', entityId: id, departmentKey: 'REFUNDS', before: { status: r.status }, after: { status: 'COMPLETED' }, metadata: { automatic: true, provider: 'CHAPA', providerRef: reference, ...mismatch } }, tx);
      await tx.notification.create({ data: { userId: r.userId, type: 'REFUND', ...notice('refund.sentChapa', { amount: (v.amount ?? amount.toString()), reference }) } });
      return u;
    });
  }

  /** Chapa said no: back to APPROVED with Chapa's reason, so finance can retry or pay by hand. */
  private async chapaFailed(id: string, key: string, reason: string, code?: string, providerRef?: string) {
    await this.prisma.$transaction(async (tx) => {
      const r = await this.lock(tx, id);
      if (r.status !== 'PROCESSING' || r.providerKey !== key) return;
      await tx.refund.update({
        where: { id },
        data: { status: 'APPROVED', processorId: null, processingStartedAt: null, providerKey: null, providerRef: null, providerStatus: code ?? 'FAILED', providerCheckedAt: new Date() },
      });
      const note = reason.slice(0, 500);
      await this.event(tx, id, null, 'CHAPA_REFUND_FAILED', 'PROCESSING', 'APPROVED', note, { providerKey: key, providerRef: providerRef ?? r.providerRef ?? null, code: code ?? null, processorId: r.processorId });
      await this.audit.record(null, { action: 'refund.chapa_failed', entityType: 'Refund', entityId: id, departmentKey: 'FINANCE', before: { status: 'PROCESSING' }, after: { status: 'APPROVED' }, metadata: { reason: note, code, providerKey: key } }, tx);
    });
    this.logger.warn({ message: 'chapa refused a refund', refundId: id, reason, code });
  }

  /**
   * Chapa told us something happened to a refund (its webhook). The payload is only a hint: any
   * reference in it (Mella's payment or refund reference, or Chapa's) picks which open refunds to re-check.
   */
  async settleChapaFor(references: string[]) {
    const refs = [...new Set(references.filter((v) => typeof v === 'string' && v.length > 0 && v.length <= 64))];
    if (!refs.length) return 0;
    const open = await this.prisma.refund.findMany({
      where: {
        method: 'CHAPA', status: 'PROCESSING',
        OR: [{ providerKey: { in: refs } }, { providerRef: { in: refs } }, { payment: { provider: 'CHAPA', OR: [{ reference: { in: refs } }, { providerRef: { in: refs } }] } }],
      },
      select: { id: true }, take: 20,
    });
    for (const r of open) await this.settleChapa(r.id);
    return open.length;
  }

  /** Staff ask Chapa now instead of waiting for the webhook or the sweep. */
  async checkChapa(actor: Actor, id: string) {
    const r = await this.get(actor, id);
    if (r.method !== 'CHAPA' || r.status !== 'PROCESSING') throw invalid('This refund is not waiting for Chapa.', 'INVALID_STATE');
    await this.settleChapa(id);
    return this.get(actor, id);
  }

  /** The processor records the Telebirr transfer they made by hand. The refund is NOT complete yet. */
  async recordTransfer(actor: Actor, id: string, dto: RecordTransferDto) {
    if (dto.transferredAt.getTime() > Date.now() + 5 * 60_000) throw invalid('The transfer date cannot be in the future.', 'VALIDATION_FAILED', { transferredAt: ['Cannot be in the future.'] });
    const reference = provider().normalizeReference(dto.transferReference);
    try {
      return await this.prisma.$transaction(async (tx) => {
        const r = await this.lock(tx, id);
        if (r.status !== 'PROCESSING') throw invalid('Start processing this refund first.', 'INVALID_STATE');
        if (r.method === 'CHAPA') throw invalid('Chapa is sending this refund; there is no transfer to record.', 'CHAPA_REFUND');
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
      if (r.method === 'CHAPA') throw invalid('Chapa confirms this refund itself.', 'CHAPA_REFUND');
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
