import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import { Auction, Payment, PaymentStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { AppConfig, CONFIG } from '../config/configuration';
import { AuditService } from '../audit/audit.service';
import { ActivityService } from '../activity/activity.service';
import { ApprovalsService } from '../approvals/approvals.service';
import { Actor } from '../common/decorators';
import { RequestContext } from '../common/utils/request-context';
import { conflict, forbid, invalid, notFound, page, statusFilter } from '../common/errors';
import { has, seesWholeQueue } from '../access/access.types';
import { AccessService } from '../access/access.service';
import { provider, RiskFlag, RISK_FLAGS } from './providers';
import { RefundsService } from './refunds.service';
import { ApprovePaymentDto, PaymentListQuery, SubmitPaymentDto, UpdatePaymentDto } from './dto';
import { notice } from '../notifications/messages';

type Tx = Prisma.TransactionClient;
const OPEN: PaymentStatus[] = ['PENDING_VERIFICATION', 'UNDER_REVIEW', 'INFO_REQUIRED'];
export type { Tx };
const SUBMISSIONS_PER_HOUR = 5;

const ADMIN_INCLUDE = {
  user: { select: { id: true, fullName: true, email: true, phone: true, status: true, createdAt: true } },
  auction: { select: { id: true, title: true, status: true, registrationFee: true } },
  registration: { select: { id: true, status: true, bidderNumber: true, createdAt: true } },
  assignedTo: { select: { id: true, fullName: true } },
  decidedBy: { select: { id: true, fullName: true } },
} satisfies Prisma.PaymentInclude;

/**
 * Manual Telebirr payment verification. A customer's submission is only a *claim*: it waits in
 * PENDING_VERIFICATION until a finance officer has checked it against the real Telebirr statement.
 */
@Injectable()
export class PaymentsService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly activity: ActivityService,
    private readonly approvals: ApprovalsService,
    private readonly refunds: RefundsService,
    private readonly access: AccessService,
    @Inject(CONFIG) private readonly config: AppConfig,
  ) {}

  onModuleInit() {
    this.approvals.register('PAYMENT_REOPEN', async (tx, approval, decider) => {
      await this.performReopen(tx, approval.entityId, approval.reason, decider);
    });
  }

  event(tx: Tx, paymentId: string, actorId: string | null, type: string, from: PaymentStatus | null, to: PaymentStatus | null, note?: string | null, metadata?: Prisma.InputJsonValue) {
    return tx.paymentEvent.create({ data: { paymentId, actorId, type, fromStatus: from, toStatus: to, note: note ?? null, metadata } });
  }

  // ---------------------------------------------------------------- risk

  private async riskFlags(
    db: Tx | PrismaService,
    input: { userId: string; senderPhone: string; reference: string; amount: Prisma.Decimal; expected: Prisma.Decimal; transactionDate: Date; registeredAt?: Date; excludeId?: string },
  ): Promise<RiskFlag[]> {
    const flags: RiskFlag[] = [];
    const user = await db.user.findUniqueOrThrow({ where: { id: input.userId }, select: { phone: true } });
    if (!input.amount.eq(input.expected)) flags.push('AMOUNT_MISMATCH');
    if (user.phone !== input.senderPhone) flags.push('SENDER_NOT_ACCOUNT_PHONE');
    const shared = await db.payment.count({ where: { senderPhone: input.senderPhone, userId: { not: input.userId }, ...(input.excludeId ? { id: { not: input.excludeId } } : {}) } });
    if (shared) flags.push('SHARED_SENDER_PHONE');
    if (Date.now() - input.transactionDate.getTime() > this.config.paymentMaxAgeDays * 86_400_000) flags.push('OLD_TRANSACTION');
    if (input.registeredAt && input.transactionDate.getTime() < input.registeredAt.getTime() - 86_400_000) flags.push('BEFORE_REGISTRATION');
    const rejected = await db.payment.count({ where: { userId: input.userId, status: 'REJECTED', updatedAt: { gt: new Date(Date.now() - 30 * 86_400_000) } } });
    if (rejected >= 2) flags.push('REPEATED_REJECTIONS');
    if (!provider().isPlausibleReference(input.reference)) flags.push('UNUSUAL_REFERENCE');
    return flags;
  }

  private assertDate(d: Date) {
    if (d.getTime() > Date.now() + 5 * 60_000) throw invalid('The transfer date cannot be in the future.', 'VALIDATION_FAILED', { transactionDate: ['Cannot be in the future.'] });
  }

  private async assertReferenceFree(db: Tx | PrismaService, reference: string, exceptId?: string) {
    const taken = await db.payment.findFirst({ where: { provider: 'TELEBIRR_MANUAL', reference, ...(exceptId ? { id: { not: exceptId } } : {}) }, select: { id: true } });
    const usedForRefund = await db.refund.findFirst({ where: { transferReference: reference }, select: { id: true } });
    if (taken || usedForRefund) {
      throw conflict('This transaction number has already been submitted. Each Telebirr transfer can only be used once.', 'DUPLICATE_REFERENCE', { reference: ['Already submitted.'] });
    }
  }

  // ---------------------------------------------------------------- customer

  /**
   * What a customer is paying for and how much is due, with every check that applies to any way of
   * paying (it must be theirs, still open, and not already paid or being verified).
   * Unfinished or abandoned online checkouts do not count as a payment.
   */
  async resolveTarget(tx: Tx, userId: string, dto: { category: 'REGISTRATION_FEE' | 'AUCTION_PAYMENT'; registrationId?: string; auctionId?: string }) {
    const notActive: PaymentStatus[] = ['REJECTED', 'EXPIRED', 'AWAITING_PAYMENT'];
    if (dto.category === 'REGISTRATION_FEE') {
      if (!dto.registrationId) throw invalid('Choose the registration you are paying for.', 'VALIDATION_FAILED', { registrationId: ['Required.'] });
      await tx.$queryRaw`SELECT id FROM "AuctionRegistration" WHERE id = ${dto.registrationId}::uuid FOR UPDATE`;
      const reg = await tx.auctionRegistration.findFirst({ where: { id: dto.registrationId, userId }, include: { auction: true } });
      if (!reg) throw notFound('Registration');
      if (reg.status !== 'PENDING_PAYMENT') throw invalid('This registration does not need a payment.', 'INVALID_STATE');
      if (['CANCELLED', 'COMPLETED', 'CLOSED'].includes(reg.auction.status) || reg.auction.endsAt <= new Date()) {
        throw invalid('This auction is no longer taking registrations.', 'INVALID_STATE');
      }
      const active = await tx.payment.count({ where: { registrationId: reg.id, status: { notIn: notActive } } });
      if (active) throw conflict('A payment for this registration is already being verified.', 'PAYMENT_EXISTS');
      return { expected: reg.auction.registrationFee, auctionId: reg.auctionId, registrationId: reg.id as string | null, registeredAt: reg.createdAt as Date | undefined, title: reg.auction.title };
    }
    if (!dto.auctionId) throw invalid('Choose the auction you are paying for.', 'VALIDATION_FAILED', { auctionId: ['Required.'] });
    await tx.$queryRaw`SELECT id FROM "Auction" WHERE id = ${dto.auctionId}::uuid FOR UPDATE`;
    const a = await tx.auction.findUnique({ where: { id: dto.auctionId } });
    if (!a || a.status !== 'COMPLETED' || a.winnerId !== userId || !a.winningAmount) throw forbid('Only the confirmed winner can pay for this auction.', 'NOT_WINNER');
    const active = await tx.payment.count({ where: { auctionId: a.id, userId, category: 'AUCTION_PAYMENT', status: { notIn: notActive } } });
    if (active) throw conflict('A payment for this auction is already being verified.', 'PAYMENT_EXISTS');
    return { expected: a.winningAmount, auctionId: a.id, registrationId: null as string | null, registeredAt: undefined as Date | undefined, title: a.title };
  }

  async submit(userId: string, dto: SubmitPaymentDto, ctx: RequestContext) {
    this.assertDate(dto.transactionDate);
    const reference = provider().normalizeReference(dto.reference);
    const recent = await this.prisma.payment.count({ where: { userId, createdAt: { gt: new Date(Date.now() - 3_600_000) } } });
    if (recent >= SUBMISSIONS_PER_HOUR) throw invalid('Too many payment submissions. Please wait a while and try again.', 'SUBMISSION_LIMIT');

    try {
      const payment = await this.prisma.$transaction(async (tx) => {
        const { expected, auctionId, registrationId, registeredAt } = await this.resolveTarget(tx, userId, dto);

        await this.assertReferenceFree(tx, reference);
        const amount = new Prisma.Decimal(dto.amount);
        const flags = await this.riskFlags(tx, { userId, senderPhone: dto.senderPhone, reference, amount, expected, transactionDate: dto.transactionDate, registeredAt });
        const p = await tx.payment.create({
          data: {
            userId, category: dto.category, provider: 'TELEBIRR_MANUAL', auctionId, registrationId,
            expectedAmount: expected, submittedAmount: amount, reference, senderPhone: dto.senderPhone, transactionDate: dto.transactionDate,
            customerNote: dto.note ?? null, riskFlags: flags,
          },
        });
        await this.event(tx, p.id, userId, 'SUBMITTED', null, 'PENDING_VERIFICATION', dto.note, { riskFlags: flags });
        return p;
      });
      await this.activity.log(userId, 'PAYMENT_SUBMITTED', ctx, { paymentId: payment.id, category: payment.category });
      await this.prisma.notification.create({ data: { userId, type: 'PAYMENT', ...notice('payment.received', { reference }) } });
      return this.customerView(payment);
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw conflict('This transaction number has already been submitted. Each Telebirr transfer can only be used once.', 'DUPLICATE_REFERENCE', { reference: ['Already submitted.'] });
      }
      throw e;
    }
  }

  /** Customers may change details only when finance asked for more information. */
  async update(userId: string, id: string, dto: UpdatePaymentDto, ctx: RequestContext) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Payment" WHERE id = ${id}::uuid FOR UPDATE`;
      const p = await tx.payment.findFirst({ where: { id, userId }, include: { registration: true } });
      if (!p) throw notFound('Payment');
      if (p.status !== 'INFO_REQUIRED') throw invalid('This payment cannot be changed now.', 'INVALID_STATE');
      if (dto.transactionDate) this.assertDate(dto.transactionDate);
      const reference = dto.reference ? provider().normalizeReference(dto.reference) : p.reference;
      if (reference !== p.reference) await this.assertReferenceFree(tx, reference, p.id);
      const amount = dto.amount !== undefined ? new Prisma.Decimal(dto.amount) : p.submittedAmount;
      const senderPhone = dto.senderPhone ?? p.senderPhone;
      const transactionDate = dto.transactionDate ?? p.transactionDate;
      const flags = await this.riskFlags(tx, { userId, senderPhone, reference, amount, expected: p.expectedAmount, transactionDate, registeredAt: p.registration?.createdAt, excludeId: p.id });
      flags.push('RESUBMITTED');
      const before = { reference: p.reference, senderPhone: p.senderPhone, submittedAmount: p.submittedAmount, transactionDate: p.transactionDate };
      const u = await tx.payment.update({
        where: { id }, data: { reference, senderPhone, submittedAmount: amount, transactionDate, riskFlags: [...new Set(flags)], status: 'PENDING_VERIFICATION', resubmissions: { increment: 1 }, customerNote: dto.response },
      });
      await this.event(tx, id, userId, 'RESUBMITTED', 'INFO_REQUIRED', 'PENDING_VERIFICATION', dto.response, { before, after: { reference, senderPhone, submittedAmount: amount.toString(), transactionDate } } as any);
      await this.activity.log(userId, 'PAYMENT_UPDATED', ctx, { paymentId: id });
      return this.customerView(u);
    });
  }

  private customerView(p: Payment) {
    const { assignedToId, assignedAt, decidedById, riskFlags, ...rest } = p;
    return rest;
  }

  async mine(userId: string) {
    const rows = await this.prisma.payment.findMany({
      where: { userId }, orderBy: { createdAt: 'desc' },
      include: { auction: { select: { id: true, title: true } }, refunds: { select: { id: true, status: true } } },
    });
    return rows.map(({ assignedToId, assignedAt, decidedById, riskFlags, ...p }) => p);
  }

  // ---------------------------------------------------------------- admin queue

  private visibility(actor: Actor): Prisma.PaymentWhereInput {
    // Staff see work that is unassigned or theirs; admins and super admins see the whole queue.
    if (seesWholeQueue(actor) || has(actor, 'payments.assign')) return {};
    return { OR: [{ assignedToId: null }, { assignedToId: actor.id }, { decidedById: actor.id }] };
  }

  async list(actor: Actor, q: PaymentListQuery) {
    const where: Prisma.PaymentWhereInput = {
      AND: [
        this.visibility(actor),
        q.status ? { status: statusFilter(q.status, PaymentStatus) } : {},
        q.category ? { category: q.category } : {},
        q.assigned === 'me' ? { assignedToId: actor.id } : q.assigned === 'unassigned' ? { assignedToId: null } : {},
        q.flagged === 'true' ? { NOT: { riskFlags: { isEmpty: true } } } : {},
        q.provider ? { provider: q.provider } : {},
        q.q ? { OR: [{ reference: { contains: q.q.replace(/[\s-]/g, '').toUpperCase() } }, { senderPhone: { contains: q.q } }, { user: { fullName: { contains: q.q, mode: 'insensitive' } } }] } : {},
      ],
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.payment.findMany({ where, include: ADMIN_INCLUDE, orderBy: [{ submittedAt: 'asc' }], skip: (q.page - 1) * q.limit, take: q.limit }),
      this.prisma.payment.count({ where }),
    ]);
    return page(items, total, q.page, q.limit);
  }

  async get(actor: Actor, id: string) {
    const p = await this.prisma.payment.findFirst({
      where: { id, ...this.visibility(actor) },
      include: {
        ...ADMIN_INCLUDE,
        events: { orderBy: { createdAt: 'asc' }, include: { actor: { select: { id: true, fullName: true } } } },
        refunds: { select: { id: true, status: true, approvedAmount: true, requestedAmount: true, createdAt: true } },
      },
    });
    if (!p) throw notFound('Payment');
    // Context for the verifier: other submissions from the same sender phone.
    const sameSender = await this.prisma.payment.findMany({
      where: { senderPhone: p.senderPhone, id: { not: p.id } }, take: 10, orderBy: { createdAt: 'desc' },
      select: { id: true, reference: true, status: true, submittedAmount: true, createdAt: true, user: { select: { id: true, fullName: true } } },
    });
    return { ...p, riskDetails: p.riskFlags.map((f) => ({ flag: f, description: RISK_FLAGS[f as RiskFlag] ?? f })), sameSender };
  }

  /** Format check + duplicate lookup for a reference the verifier is looking at in Telebirr. */
  async checkReference(raw: string) {
    const reference = provider().normalizeReference(raw);
    const payment = await this.prisma.payment.findFirst({ where: { reference }, select: { id: true, status: true, user: { select: { fullName: true } }, createdAt: true } });
    const refund = await this.prisma.refund.findFirst({ where: { transferReference: reference }, select: { id: true, status: true } });
    return { reference, plausible: provider().isPlausibleReference(reference), payment, refund };
  }

  private async lockOpen(tx: Tx, id: string) {
    await tx.$queryRaw`SELECT id FROM "Payment" WHERE id = ${id}::uuid FOR UPDATE`;
    const p = await tx.payment.findUnique({ where: { id }, include: { auction: true } });
    if (!p) throw notFound('Payment');
    return p;
  }

  private assertNotPayer(actor: Actor, p: Payment) {
    if (p.userId === actor.id) throw forbid('You cannot verify your own payment.', 'SELF_ACTION_FORBIDDEN');
  }

  async claim(actor: Actor, id: string) {
    return this.prisma.$transaction(async (tx) => {
      const p = await this.lockOpen(tx, id);
      this.assertNotPayer(actor, p);
      if (!['PENDING_VERIFICATION', 'UNDER_REVIEW'].includes(p.status)) throw invalid('This payment is not waiting for verification.', 'INVALID_STATE');
      if (p.assignedToId && p.assignedToId !== actor.id) throw forbid('A colleague is already verifying this payment.', 'ALREADY_ASSIGNED');
      const u = await tx.payment.update({ where: { id }, data: { status: 'UNDER_REVIEW', assignedToId: actor.id, assignedAt: new Date() } });
      await this.event(tx, id, actor.id, 'CLAIMED', p.status, 'UNDER_REVIEW');
      await this.audit.record(actor, { action: 'payment.claimed', entityType: 'Payment', entityId: id, departmentKey: 'FINANCE', before: { status: p.status, assignedToId: p.assignedToId }, after: { status: u.status, assignedToId: actor.id } }, tx);
      return u;
    });
  }

  async assign(actor: Actor, id: string, userId: string) {
    const target = await this.access.profile(userId);
    if (!target.permissions.has('payments.verify')) throw invalid('That person cannot verify payments.', 'NOT_VERIFIER');
    return this.prisma.$transaction(async (tx) => {
      const p = await this.lockOpen(tx, id);
      if (p.userId === userId) throw forbid('A payment cannot be assigned to the customer who made it.', 'SELF_ACTION_FORBIDDEN');
      if (!OPEN.includes(p.status) || p.status === 'INFO_REQUIRED') throw invalid('Only payments waiting for verification can be assigned.', 'INVALID_STATE');
      const u = await tx.payment.update({ where: { id }, data: { assignedToId: userId, assignedAt: new Date(), status: 'UNDER_REVIEW' } });
      await this.event(tx, id, actor.id, 'ASSIGNED', p.status, 'UNDER_REVIEW', null, { assignedToId: userId });
      await this.audit.record(actor, { action: 'payment.assigned', entityType: 'Payment', entityId: id, departmentKey: 'FINANCE', before: { assignedToId: p.assignedToId }, after: { assignedToId: userId } }, tx);
      await tx.notification.create({ data: { userId, type: 'PAYMENT', title: 'Payment assigned to you', body: `Please verify Telebirr transaction ${p.reference}.` } });
      return u;
    });
  }

  async release(actor: Actor, id: string) {
    return this.prisma.$transaction(async (tx) => {
      const p = await this.lockOpen(tx, id);
      if (p.status !== 'UNDER_REVIEW') throw invalid('This payment is not under review.', 'INVALID_STATE');
      if (p.assignedToId !== actor.id && !has(actor, 'payments.assign')) throw forbid('Only the assigned verifier can release this payment.');
      const u = await tx.payment.update({ where: { id }, data: { status: 'PENDING_VERIFICATION', assignedToId: null, assignedAt: null } });
      await this.event(tx, id, actor.id, 'RELEASED', 'UNDER_REVIEW', 'PENDING_VERIFICATION');
      await this.audit.record(actor, { action: 'payment.released', entityType: 'Payment', entityId: id, departmentKey: 'FINANCE', before: { assignedToId: p.assignedToId } }, tx);
      return u;
    });
  }

  private assertDecider(actor: Actor, p: Payment) {
    this.assertNotPayer(actor, p);
    if (p.status !== 'UNDER_REVIEW') throw invalid('Claim this payment for review first.', 'INVALID_STATE');
    if (p.assignedToId !== actor.id) throw forbid('Only the verifier assigned to this payment can decide it.', 'NOT_ASSIGNED');
  }

  async approve(actor: Actor, id: string, dto: ApprovePaymentDto) {
    return this.prisma.$transaction(async (tx) => {
      const p = await this.lockOpen(tx, id);
      this.assertDecider(actor, p);
      if (p.submittedAmount.lt(p.expectedAmount)) {
        throw invalid(`The customer paid less than the ${p.expectedAmount.toString()} ETB due. Reject it or ask for more information.`, 'UNDERPAID');
      }
      const reopened = await tx.paymentEvent.findFirst({ where: { paymentId: id, type: 'REOPENED' }, orderBy: { createdAt: 'desc' } });
      if (reopened && (await this.access.strictSeparation(tx))) {
        const lastDecision = await tx.paymentEvent.findFirst({ where: { paymentId: id, type: { in: ['APPROVED', 'REJECTED'] }, createdAt: { lt: reopened.createdAt } }, orderBy: { createdAt: 'desc' } });
        if (lastDecision?.actorId === actor.id) throw forbid('A reopened payment must be verified by someone other than the original verifier.', 'SOD_SAME_PERSON');
      }
      const u = await tx.payment.update({ where: { id }, data: { status: 'APPROVED', decidedById: actor.id, decidedAt: new Date(), verificationNotes: dto.note, infoRequest: null } });
      await this.event(tx, id, actor.id, 'APPROVED', 'UNDER_REVIEW', 'APPROVED', dto.note, { referenceConfirmed: true, amountConfirmed: true, senderConfirmed: true });

      const message = await this.applyApproval(tx, p, u, actor, actor.id, p.provider === 'CHAPA');
      await this.audit.record(actor, { action: 'payment.approved', entityType: 'Payment', entityId: id, departmentKey: 'FINANCE', before: { status: p.status }, after: { status: 'APPROVED' }, metadata: { note: dto.note, reference: p.reference, amount: p.submittedAmount, riskFlags: p.riskFlags } }, tx);
      await tx.notification.create({ data: { userId: p.userId, type: 'PAYMENT', ...message } });
      return u;
    });
  }

  /**
   * What an approved payment unlocks. Shared by manual verification and confirmed online payments.
   * `actor` is null for an automatic (Chapa-confirmed) approval; `requesterId` then names the payer
   * as the one a system refund is opened for. Returns the notice to send the customer.
   */
  async applyApproval(tx: Tx, p: Payment & { auction: Auction | null }, u: Payment, actor: Actor | null, requesterId: string, online: boolean) {
    const key = (k: 'verified' | 'verifiedCancelled' | 'verifiedEnded' | 'verifiedBid' | 'verifiedReview') =>
      (online ? `payment.chapa${k[0].toUpperCase()}${k.slice(1)}` : `payment.${k}`) as Parameters<typeof notice>[0];
    let message = notice(key('verified'), { reference: p.reference });
    if (p.category === 'REGISTRATION_FEE' && p.registrationId) {
      const reg = await tx.auctionRegistration.findUniqueOrThrow({ where: { id: p.registrationId } });
      if (p.auction && ['CANCELLED'].includes(p.auction.status)) {
        // Refunded like the cancellation's other fees: approved already (the queue sends a Chapa one within a minute).
        await this.refunds.openCancelRefunds(tx, [u], `Fee verified after “${p.auction.title}” was cancelled`, requesterId, null);
        message = notice(key('verifiedCancelled'), { reference: p.reference });
      } else if (p.auction && ['CLOSED', 'COMPLETED'].includes(p.auction.status)) {
        // Bidding is over: the fee can no longer buy a place, so it goes back instead of approving the bidder.
        await this.refunds.openSystemRefund(tx, u, 'STAFF', `Fee verified after bidding on “${p.auction.title}” had ended`, requesterId);
        message = notice(key('verifiedEnded'), { reference: p.reference });
      } else if (reg.status === 'PENDING_PAYMENT') {
        const customer = await tx.user.findUniqueOrThrow({ where: { id: p.userId }, select: { status: true } });
        // A verified fee approves the bidder at once, unless this lot needs a manual eligibility
        // review or the account is not active (those wait for the Registration team).
        const auto = !p.auction?.requireEligibilityReview && customer.status === 'ACTIVE';
        await tx.auctionRegistration.update({
          where: { id: reg.id },
          data: auto
            ? { status: 'APPROVED', eligibilityDecidedAt: new Date(), eligibilityNote: 'Approved automatically when the registration fee was verified.' }
            : { status: 'PAYMENT_VERIFIED' },
        });
        if (auto) {
          await this.audit.record(actor, { action: 'registration.auto_approved', entityType: 'AuctionRegistration', entityId: reg.id, departmentKey: 'REGISTRATION', before: { status: reg.status }, after: { status: 'APPROVED' }, metadata: { paymentId: p.id } }, tx);
          message = notice(key('verifiedBid'), { reference: p.reference });
        } else {
          message = notice(key('verifiedReview'), { reference: p.reference });
        }
      }
    }
    return message;
  }

  async reject(actor: Actor, id: string, note: string) {
    return this.prisma.$transaction(async (tx) => {
      const p = await this.lockOpen(tx, id);
      this.assertDecider(actor, p);
      const u = await tx.payment.update({ where: { id }, data: { status: 'REJECTED', decidedById: actor.id, decidedAt: new Date(), verificationNotes: note } });
      await this.event(tx, id, actor.id, 'REJECTED', 'UNDER_REVIEW', 'REJECTED', note);
      await this.audit.record(actor, { action: 'payment.rejected', entityType: 'Payment', entityId: id, departmentKey: 'FINANCE', before: { status: p.status }, after: { status: 'REJECTED' }, metadata: { note, reference: p.reference } }, tx);
      await tx.notification.create({ data: { userId: p.userId, type: 'PAYMENT', ...notice('payment.rejected', { reference: p.reference, note }) } });
      return u;
    });
  }

  async requestInfo(actor: Actor, id: string, message: string) {
    return this.prisma.$transaction(async (tx) => {
      const p = await this.lockOpen(tx, id);
      this.assertDecider(actor, p);
      const u = await tx.payment.update({ where: { id }, data: { status: 'INFO_REQUIRED', infoRequest: message } });
      await this.event(tx, id, actor.id, 'INFO_REQUESTED', 'UNDER_REVIEW', 'INFO_REQUIRED', message);
      await this.audit.record(actor, { action: 'payment.info_requested', entityType: 'Payment', entityId: id, departmentKey: 'FINANCE', before: { status: p.status }, after: { status: 'INFO_REQUIRED' }, metadata: { message } }, tx);
      await tx.notification.create({ data: { userId: p.userId, type: 'PAYMENT', ...notice('payment.infoRequested', { message }) } });
      return u;
    });
  }

  async requestReopen(actor: Actor, id: string, reason: string) {
    const p = await this.prisma.payment.findUnique({ where: { id } });
    if (!p) throw notFound('Payment');
    if (!['APPROVED', 'REJECTED'].includes(p.status)) throw invalid('Only decided payments can be reopened.', 'INVALID_STATE');
    return this.approvals.request(actor, { type: 'PAYMENT_REOPEN', entityType: 'Payment', entityId: id, reason, payload: { reference: p.reference, status: p.status } });
  }

  private async performReopen(tx: Tx, id: string, reason: string, decider: Actor) {
    const p = await this.lockOpen(tx, id);
    if (!['APPROVED', 'REJECTED'].includes(p.status)) throw invalid('Only decided payments can be reopened.', 'INVALID_STATE');
    if (p.status === 'APPROVED') {
      const refund = await tx.refund.count({ where: { paymentId: id, status: { not: 'REJECTED' } } });
      if (refund) throw invalid('A refund exists for this payment, so it cannot be reopened.', 'HAS_REFUND');
      if (p.registrationId) {
        const bids = await tx.bid.count({ where: { registrationId: p.registrationId } });
        if (bids) throw invalid('The customer has already bid with this registration. Void the bids first.', 'HAS_BIDS');
        await tx.auctionRegistration.update({ where: { id: p.registrationId }, data: { status: 'PENDING_PAYMENT', eligibilityDecidedAt: null, eligibilityDecidedById: null } });
      }
    }
    await tx.payment.update({ where: { id }, data: { status: 'PENDING_VERIFICATION', assignedToId: null, assignedAt: null, decidedById: null, decidedAt: null } });
    await this.event(tx, id, decider.id, 'REOPENED', p.status, 'PENDING_VERIFICATION', reason);
    await this.audit.record(decider, { action: 'payment.reopened', entityType: 'Payment', entityId: id, departmentKey: 'FINANCE', before: { status: p.status }, after: { status: 'PENDING_VERIFICATION' }, metadata: { reason } }, tx);
    await tx.notification.create({ data: { userId: p.userId, type: 'PAYMENT', ...notice('payment.reopened', { reference: p.reference }) } });
  }
}
