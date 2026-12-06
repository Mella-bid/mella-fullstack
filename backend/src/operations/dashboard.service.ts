import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { Actor } from '../common/decorators';
import { has } from '../access/access.types';
import { ApprovalsService } from '../approvals/approvals.service';

const num = (d: Prisma.Decimal | null | undefined) => (d ? Number(d) : 0);
const OPEN_PAYMENT = ['PENDING_VERIFICATION', 'UNDER_REVIEW', 'INFO_REQUIRED'] as const;
const OPEN_REFUND = ['REQUESTED', 'UNDER_REVIEW', 'APPROVED', 'PROCESSING'] as const;

/** Admin dashboard. Each block is only computed for people allowed to see that area. */
@Injectable()
export class DashboardService {
  constructor(private readonly prisma: PrismaService, private readonly approvals: ApprovalsService) {}

  async overview(actor: Actor) {
    const can = (...perms: string[]) => perms.some((p) => has(actor, p));
    const out: Record<string, unknown> = {};
    const customerWhere: Prisma.UserWhereInput = { deletedAt: null, roles: { every: { role: { level: 'CUSTOMER' } } } };

    if (can('customers.read', 'reports.read')) {
      const [total, verified, newThisWeek] = await Promise.all([
        this.prisma.user.count({ where: customerWhere }),
        this.prisma.user.count({ where: { ...customerWhere, registrations: { some: { status: { in: ['PAYMENT_VERIFIED', 'APPROVED'] } } } } }),
        this.prisma.user.count({ where: { ...customerWhere, createdAt: { gt: new Date(Date.now() - 7 * 86_400_000) } } }),
      ]);
      out.customers = { total, verified, newThisWeek };
    }
    if (can('registrations.read', 'reports.read')) {
      const [awaitingPayment, awaitingEligibility, approved] = await Promise.all([
        this.prisma.auctionRegistration.count({ where: { status: 'PENDING_PAYMENT' } }),
        this.prisma.auctionRegistration.count({ where: { status: 'PAYMENT_VERIFIED' } }),
        this.prisma.auctionRegistration.count({ where: { status: 'APPROVED' } }),
      ]);
      out.registrations = { awaitingPayment, awaitingEligibility, approved, pending: awaitingPayment + awaitingEligibility };
    }
    if (can('payments.read', 'reports.read')) {
      const [pending, flagged, infoRequired, assignedToMe] = await Promise.all([
        this.prisma.payment.count({ where: { status: { in: ['PENDING_VERIFICATION', 'UNDER_REVIEW'] } } }),
        this.prisma.payment.count({ where: { status: { in: [...OPEN_PAYMENT] }, NOT: { riskFlags: { isEmpty: true } } } }),
        this.prisma.payment.count({ where: { status: 'INFO_REQUIRED' } }),
        this.prisma.payment.count({ where: { status: 'UNDER_REVIEW', assignedToId: actor.id } }),
      ]);
      out.payments = { pending, flagged, infoRequired, assignedToMe };
    }
    if (can('auctions.read', 'reports.read')) {
      const now = new Date();
      const soon = new Date(now.getTime() + 48 * 3_600_000);
      const [active, upcoming, completed, totalBids, winners, drafts, atRisk, missed] = await Promise.all([
        this.prisma.auction.count({ where: { status: { in: ['LIVE', 'PAUSED'] } } }),
        this.prisma.auction.count({ where: { status: 'PUBLISHED', endsAt: { gt: now } } }),
        this.prisma.auction.count({ where: { status: 'COMPLETED' } }),
        this.prisma.bid.count({ where: { void: null } }),
        this.prisma.auction.count({ where: { status: 'COMPLETED', winnerId: { not: null } } }),
        this.prisma.auction.count({ where: { status: 'DRAFT' } }),
        this.prisma.auction.findMany({ where: { status: 'PUBLISHED', startsAt: { lte: soon }, endsAt: { gt: now } }, select: { id: true, title: true, startsAt: true, registrationGoal: true }, orderBy: { startsAt: 'asc' }, take: 10 }),
        // Closing time passed before the goal was met: bidding never opened. Cancelling refunds every paid fee.
        this.prisma.auction.findMany({ where: { status: 'PUBLISHED', endsAt: { lte: now } }, select: { id: true, title: true, endsAt: true, registrationGoal: true, _count: { select: { payments: { where: { status: { not: 'REJECTED' } } } } } }, orderBy: { endsAt: 'asc' }, take: 20 }),
      ]);
      const counts = atRisk.length
        ? new Map((await this.prisma.auctionRegistration.groupBy({ by: ['auctionId'], where: { auctionId: { in: atRisk.map((a) => a.id) }, status: { in: ['PAYMENT_VERIFIED', 'APPROVED'] } }, _count: { _all: true } })).map((r) => [r.auctionId, r._count._all]))
        : new Map<string, number>();
      out.auctions = {
        active, upcoming, completed, drafts, totalBids, winningBidders: winners,
        goalAtRisk: atRisk.map((a) => ({ ...a, confirmed: counts.get(a.id) ?? 0 })).filter((a) => a.confirmed < a.registrationGoal),
        missedGoal: missed.map(({ _count, ...a }) => ({ ...a, payments: _count.payments })),
      };
    }
    if (can('refunds.read', 'reports.read')) {
      const [pending, completed, completedSum, awaitingMe] = await Promise.all([
        this.prisma.refund.count({ where: { status: { in: [...OPEN_REFUND] } } }),
        this.prisma.refund.count({ where: { status: 'COMPLETED' } }),
        this.prisma.refund.aggregate({ where: { status: 'COMPLETED' }, _sum: { approvedAmount: true } }),
        this.prisma.refund.count({ where: { OR: [{ status: 'UNDER_REVIEW', reviewerId: actor.id, reviewedAt: null }, { status: 'PROCESSING', processorId: actor.id, transferRecordedAt: null }] } }),
      ]);
      out.refunds = { pending, completed, completedAmount: num(completedSum._sum.approvedAmount), awaitingMe };
    }
    if (can('reports.read', 'payments.read')) out.finance = await this.financeSummary();
    if (can('reports.read') || actor.level === 'SUPER_ADMIN' || actor.level === 'ADMIN') out.departments = await this.departmentActivity(actor);
    if (can('disputes.read')) out.disputes = { open: await this.prisma.bidDispute.count({ where: { status: { in: ['OPEN', 'UNDER_REVIEW'] } } }) };

    const [myTasks, overdue] = await Promise.all([
      this.prisma.task.count({ where: { assigneeId: actor.id, status: { in: ['OPEN', 'IN_PROGRESS', 'BLOCKED'] } } }),
      this.prisma.task.count({ where: { assigneeId: actor.id, status: { in: ['OPEN', 'IN_PROGRESS', 'BLOCKED'] }, dueAt: { lt: new Date() } } }),
    ]);
    out.myWork = { openTasks: myTasks, overdueTasks: overdue, approvalsWaiting: await this.approvals.pendingCount(actor) };
    return out;
  }

  async financeSummary(from?: Date, to?: Date) {
    const range = from || to ? { gte: from, lte: to } : undefined;
    const [byCategory, refunds, months] = await Promise.all([
      this.prisma.payment.groupBy({ by: ['category'], where: { status: 'APPROVED', ...(range ? { decidedAt: range } : {}) }, _sum: { submittedAmount: true }, _count: { _all: true } }),
      this.prisma.refund.aggregate({ where: { status: 'COMPLETED', ...(range ? { completedAt: range } : {}) }, _sum: { approvedAmount: true }, _count: { _all: true } }),
      this.prisma.$queryRaw<{ month: Date; category: string; total: Prisma.Decimal; count: bigint }[]>`
        SELECT date_trunc('month', "decidedAt") AS month, "category"::text AS category, SUM("submittedAmount") AS total, COUNT(*) AS count
        FROM "Payment" WHERE "status" = 'APPROVED' AND "decidedAt" > now() - interval '6 months'
        GROUP BY 1, 2 ORDER BY 1`,
    ]);
    const received = byCategory.reduce((s, c) => s + num(c._sum.submittedAmount), 0);
    const refunded = num(refunds._sum.approvedAmount);
    return {
      received,
      refunded,
      net: received - refunded,
      byCategory: byCategory.map((c) => ({ category: c.category, total: num(c._sum.submittedAmount), count: c._count._all })),
      refundsCompleted: refunds._count._all,
      monthly: months.map((m) => ({ month: m.month, category: m.category, total: Number(m.total), count: Number(m.count) })),
    };
  }

  private async departmentActivity(actor: Actor) {
    const since = new Date(Date.now() - 7 * 86_400_000);
    const visible = actor.level === 'SUPER_ADMIN' || has(actor, 'reports.read') ? undefined : actor.departments.map((d) => d.key);
    const [depts, actions, tasks] = await Promise.all([
      this.prisma.department.findMany({ where: { isActive: true, ...(visible ? { key: { in: visible } } : {}) }, select: { id: true, key: true, name: true, _count: { select: { members: true } } }, orderBy: { name: 'asc' } }),
      this.prisma.auditLog.groupBy({ by: ['departmentKey'], where: { createdAt: { gt: since }, departmentKey: { not: null } }, _count: { _all: true } }),
      this.prisma.task.groupBy({ by: ['departmentId'], where: { status: { in: ['OPEN', 'IN_PROGRESS', 'BLOCKED'] } }, _count: { _all: true } }),
    ]);
    const a = new Map(actions.map((x) => [x.departmentKey, x._count._all]));
    const t = new Map(tasks.map((x) => [x.departmentId, x._count._all]));
    return depts.map((d) => ({ id: d.id, key: d.key, name: d.name, members: d._count.members, actionsLast7Days: a.get(d.key) ?? 0, openTasks: t.get(d.id) ?? 0 }));
  }

  /** CSV of approved payments. Cells are escaped against spreadsheet formula injection. */
  async paymentsCsv(from?: Date, to?: Date) {
    const rows = await this.prisma.payment.findMany({
      where: { status: 'APPROVED', ...(from || to ? { decidedAt: { gte: from, lte: to } } : {}) },
      orderBy: { decidedAt: 'asc' }, take: 20_000,
      include: { user: { select: { fullName: true } }, auction: { select: { title: true } }, decidedBy: { select: { fullName: true } } },
    });
    const cell = (v: unknown) => {
      let s = v == null ? '' : v instanceof Date ? v.toISOString() : String(v);
      if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
      return `"${s.replace(/"/g, '""')}"`;
    };
    const header = ['Payment ID', 'Customer', 'Category', 'Auction', 'Expected (ETB)', 'Received (ETB)', 'Telebirr reference', 'Sender phone', 'Transaction date', 'Submitted', 'Verified at', 'Verified by'];
    const lines = rows.map((p) => [p.id, p.user.fullName, p.category, p.auction?.title, p.expectedAmount, p.submittedAmount, p.reference, p.senderPhone, p.transactionDate, p.submittedAt, p.decidedAt, p.decidedBy?.fullName].map(cell).join(','));
    return [header.map(cell).join(','), ...lines].join('\r\n');
  }
}
