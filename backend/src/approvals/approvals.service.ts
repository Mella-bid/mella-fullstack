import { Injectable } from '@nestjs/common';
import { ApprovalRequest, ApprovalStatus, ApprovalType, Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { Actor } from '../common/decorators';
import { conflict, forbid, invalid, notFound, page, statusFilter } from '../common/errors';
import { has } from '../access/access.types';
import { AccessService } from '../access/access.service';

export type ApprovalExecutor = (tx: Prisma.TransactionClient, approval: ApprovalRequest, decider: Actor) => Promise<void>;
/** Runs once an approved request's transaction has committed (e.g. to start background work it queued). Must not throw. */
export type ApprovalFollowUp = (approval: ApprovalRequest) => void;

/** Which permission may decide each kind of request. */
export const APPROVER_PERMISSION: Record<ApprovalType, string> = {
  AUCTION_CANCEL: 'approvals.auctions',
  BID_VOID: 'approvals.auctions',
  PAYMENT_REOPEN: 'approvals.finance',
};

/**
 * Approval requests. A sensitive operation is first recorded as a PENDING request; it only runs when
 * someone holding the approver permission approves it. In strict separation mode that must be a
 * *different* person (four-eyes); in flexible mode the requester may approve it too. Feature modules register the
 * code that performs the operation (the executor), which runs inside the approval's transaction.
 */
@Injectable()
export class ApprovalsService {
  private readonly executors = new Map<ApprovalType, ApprovalExecutor>();
  private readonly followUps = new Map<ApprovalType, ApprovalFollowUp>();

  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService, private readonly access: AccessService) {}

  register(type: ApprovalType, executor: ApprovalExecutor, afterCommit?: ApprovalFollowUp) {
    this.executors.set(type, executor);
    if (afterCommit) this.followUps.set(type, afterCommit);
  }

  async request(
    actor: Actor,
    input: { type: ApprovalType; entityType: string; entityId: string; reason: string; payload?: Prisma.InputJsonValue },
    db: Prisma.TransactionClient | PrismaService = this.prisma,
  ) {
    const open = await db.approvalRequest.findFirst({ where: { type: input.type, entityType: input.entityType, entityId: input.entityId, status: 'PENDING' } });
    if (open) throw conflict('A request for this is already waiting for approval.', 'APPROVAL_PENDING');
    const approval = await db.approvalRequest.create({
      data: { type: input.type, entityType: input.entityType, entityId: input.entityId, reason: input.reason, payload: input.payload, requestedById: actor.id },
    });
    await this.audit.record(actor, { action: 'approval.requested', entityType: input.entityType, entityId: input.entityId, after: { approvalId: approval.id, type: input.type, reason: input.reason, payload: input.payload } }, db);
    return approval;
  }

  async list(actor: Actor, q: { page: number; limit: number; status?: string }) {
    const decidable = (Object.keys(APPROVER_PERMISSION) as ApprovalType[]).filter((t) => has(actor, APPROVER_PERMISSION[t]));
    const where: Prisma.ApprovalRequestWhereInput = {
      ...(q.status ? { status: statusFilter(q.status, ApprovalStatus) } : {}),
      OR: [{ requestedById: actor.id }, ...(decidable.length ? [{ type: { in: decidable } }] : [])],
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.approvalRequest.findMany({
        where, orderBy: [{ status: 'asc' }, { createdAt: 'desc' }], skip: (q.page - 1) * q.limit, take: q.limit,
        include: { requestedBy: { select: { id: true, fullName: true } }, decidedBy: { select: { id: true, fullName: true } } },
      }),
      this.prisma.approvalRequest.count({ where }),
    ]);
    const strict = await this.access.strictSeparation();
    return page(items.map((a) => ({ ...a, canDecide: a.status === 'PENDING' && (!strict || a.requestedById !== actor.id) && has(actor, APPROVER_PERMISSION[a.type]) })), total, q.page, q.limit);
  }

  async pendingCount(actor: Actor) {
    const decidable = (Object.keys(APPROVER_PERMISSION) as ApprovalType[]).filter((t) => has(actor, APPROVER_PERMISSION[t]));
    if (!decidable.length) return 0;
    const strict = await this.access.strictSeparation();
    return this.prisma.approvalRequest.count({ where: { status: 'PENDING', type: { in: decidable }, ...(strict ? { requestedById: { not: actor.id } } : {}) } });
  }

  async decide(actor: Actor, id: string, approve: boolean, note?: string) {
    const decided = await this.prisma.$transaction(async (tx) => {
      // Lock the row so two approvers cannot both act on it.
      await tx.$queryRaw`SELECT id FROM "ApprovalRequest" WHERE id = ${id}::uuid FOR UPDATE`;
      const approval = await tx.approvalRequest.findUnique({ where: { id } });
      if (!approval) throw notFound('Approval request');
      if (approval.status !== 'PENDING') throw invalid('This request has already been decided.', 'ALREADY_DECIDED');
      if (!has(actor, APPROVER_PERMISSION[approval.type])) throw forbid('You cannot decide this kind of request.');
      if (approval.requestedById === actor.id && (await this.access.strictSeparation(tx))) throw forbid('You cannot approve your own request. Another approver must decide it.', 'SELF_APPROVAL');
      if (!approve && !note?.trim()) throw invalid('Explain why you are rejecting this request.', 'VALIDATION_FAILED', { note: ['Give a reason.'] });

      const decided = await tx.approvalRequest.update({
        where: { id }, data: { status: approve ? 'APPROVED' : 'REJECTED', decidedById: actor.id, decidedAt: new Date(), decisionNote: note ?? null },
      });
      if (approve) {
        const run = this.executors.get(approval.type);
        if (!run) throw new Error(`No executor registered for ${approval.type}`);
        await run(tx, decided, actor);
        await tx.approvalRequest.update({ where: { id }, data: { executedAt: new Date() } });
      }
      await this.audit.record(actor, { action: approve ? 'approval.approved' : 'approval.rejected', entityType: approval.entityType, entityId: approval.entityId, metadata: { approvalId: id, type: approval.type, note } }, tx);
      await tx.notification.create({
        data: { userId: approval.requestedById, type: 'SYSTEM', title: `Request ${approve ? 'approved' : 'rejected'}`, body: `Your ${approval.type.replace(/_/g, ' ').toLowerCase()} request was ${approve ? 'approved and carried out' : 'rejected'}${note ? `: ${note}` : '.'}` },
      });
      return decided;
    }, { timeout: 20_000 });
    if (decided.status === 'APPROVED') {
      try {
        this.followUps.get(decided.type)?.(decided);
      } catch {
        // A follow-up only speeds things up; its work is picked up later anyway.
      }
    }
    return decided;
  }

  async cancel(actor: Actor, id: string) {
    const approval = await this.prisma.approvalRequest.findUnique({ where: { id } });
    if (!approval) throw notFound('Approval request');
    if (approval.requestedById !== actor.id) throw forbid('Only the person who asked can withdraw a request.');
    if (approval.status !== 'PENDING') throw invalid('This request has already been decided.', 'ALREADY_DECIDED');
    return this.prisma.$transaction(async (tx) => {
      const out = await tx.approvalRequest.update({ where: { id }, data: { status: 'CANCELLED', decidedAt: new Date() } });
      await this.audit.record(actor, { action: 'approval.cancelled', entityType: approval.entityType, entityId: approval.entityId, metadata: { approvalId: id } }, tx);
      return out;
    });
  }
}
