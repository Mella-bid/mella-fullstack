import { Injectable, NotFoundException } from '@nestjs/common';
import { NotificationType } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import type { Language } from '../common/validators';
import { noticeText, type notice } from './messages';

@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  /** `message` comes from notice(key, values) so the app can show it in the reader's language. */
  create(userId: string, type: NotificationType, message: ReturnType<typeof notice>) {
    return this.prisma.notification.create({ data: { userId, type, ...message } });
  }

  async list(userId: string, page: number, limit: number, lang: Language = 'en') {
    const [items, total, unreadCount] = await this.prisma.$transaction([
      this.prisma.notification.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, skip: (page - 1) * limit, take: limit }),
      this.prisma.notification.count({ where: { userId } }),
      this.prisma.notification.count({ where: { userId, readAt: null } }),
    ]);
    return { items: items.map(({ messageKey, messageParams, ...n }) => ({ ...n, ...noticeText({ ...n, messageKey, messageParams }, lang) })), total, unreadCount, page, limit };
  }

  async markRead(userId: string, id: string) {
    const res = await this.prisma.notification.updateMany({ where: { id, userId, readAt: null }, data: { readAt: new Date() } });
    if (res.count === 0) {
      const exists = await this.prisma.notification.findFirst({ where: { id, userId }, select: { id: true } });
      if (!exists) throw new NotFoundException('Notification not found.');
    }
    return { ok: true };
  }

  async markAllRead(userId: string) {
    const res = await this.prisma.notification.updateMany({ where: { userId, readAt: null }, data: { readAt: new Date() } });
    return { updated: res.count };
  }
}
