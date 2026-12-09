import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { Actor } from '../common/decorators';

type Db = PrismaService | Prisma.TransactionClient;

export interface AuditEntry {
  action: string;
  entityType: string;
  entityId?: string | null;
  departmentKey?: string | null;
  before?: unknown;
  after?: unknown;
  metadata?: unknown;
}

/** Strips values that must never be stored in the audit trail and makes Decimals/Dates JSON-safe. */
function sanitize(value: unknown): Prisma.InputJsonValue | undefined {
  if (value === undefined || value === null) return undefined;
  return JSON.parse(JSON.stringify(value, (key, v) => (/(password|token|hash)/i.test(key) ? '[redacted]' : v)));
}

/**
 * Administrative audit trail. Always written inside the same transaction as the change it records,
 * so an action without its audit entry cannot be committed. The table itself is append-only.
 */
@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  record(actor: Pick<Actor, 'id' | 'meta'> | null, entry: AuditEntry, db: Db = this.prisma) {
    return db.auditLog.create({ data: this.row(actor, entry) });
  }

  /** Many entries by one actor in a single insert (e.g. every refund of a cancelled auction). */
  recordMany(actor: Pick<Actor, 'id' | 'meta'> | null, entries: AuditEntry[], db: Db = this.prisma) {
    return db.auditLog.createMany({ data: entries.map((e) => this.row(actor, e)) });
  }

  private row(actor: Pick<Actor, 'id' | 'meta'> | null, entry: AuditEntry): Prisma.AuditLogCreateManyInput {
    return {
      actorId: actor?.id ?? null,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId ?? null,
      departmentKey: entry.departmentKey ?? null,
      before: sanitize(entry.before),
      after: sanitize(entry.after),
      metadata: sanitize(entry.metadata),
      ipAddress: actor?.meta.ip ?? null,
      userAgent: actor?.meta.userAgent ?? null,
      requestId: actor?.meta.requestId ?? null,
    };
  }

  async list(q: { page: number; limit: number; actorId?: string; entityType?: string; entityId?: string; action?: string; from?: Date; to?: Date }) {
    const where: Prisma.AuditLogWhereInput = {
      ...(q.actorId ? { actorId: q.actorId } : {}),
      ...(q.entityType ? { entityType: q.entityType } : {}),
      ...(q.entityId ? { entityId: q.entityId } : {}),
      ...(q.action ? { action: { startsWith: q.action } } : {}),
      ...(q.from || q.to ? { createdAt: { ...(q.from ? { gte: q.from } : {}), ...(q.to ? { lte: q.to } : {}) } } : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.auditLog.findMany({
        where, orderBy: { createdAt: 'desc' }, skip: (q.page - 1) * q.limit, take: q.limit,
        include: { actor: { select: { id: true, fullName: true, email: true } } },
      }),
      this.prisma.auditLog.count({ where }),
    ]);
    return { items, total, page: q.page, limit: q.limit };
  }
}
