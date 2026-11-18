import { Injectable, Logger } from '@nestjs/common';
import { ActivityAction, Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { RequestContext } from '../common/utils/request-context';

@Injectable()
export class ActivityService {
  private readonly logger = new Logger(ActivityService.name);
  constructor(private readonly prisma: PrismaService) {}

  /** Audit logging must never break the user's request. */
  async log(userId: string | null, action: ActivityAction, ctx?: Partial<RequestContext>, metadata?: Prisma.InputJsonValue) {
    try {
      await this.prisma.activityLog.create({
        data: { userId, action, metadata, ipAddress: ctx?.ip ?? null, userAgent: ctx?.userAgent ?? null },
      });
    } catch (e) {
      this.logger.warn({ message: 'activity log failed', action, error: (e as Error).message });
    }
  }

  async list(userId: string, page: number, limit: number) {
    const [items, total] = await this.prisma.$transaction([
      this.prisma.activityLog.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        select: { id: true, action: true, ipAddress: true, userAgent: true, createdAt: true },
      }),
      this.prisma.activityLog.count({ where: { userId } }),
    ]);
    return { items, total, page, limit };
  }
}
