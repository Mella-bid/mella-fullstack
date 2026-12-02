import { Injectable } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { classifyIdentifier } from '../common/utils/normalize';
import { toPublicUser, UserWithRelations } from './user.mapper';

const INCLUDE = { profile: true, roles: { include: { role: true } } } as const;

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  findById(id: string): Promise<UserWithRelations | null> {
    return this.prisma.user.findFirst({ where: { id, deletedAt: null }, include: INCLUDE });
  }

  findByIdentifier(identifier: string): Promise<UserWithRelations | null> {
    const { kind, value } = classifyIdentifier(identifier);
    const where =
      kind === 'email' ? { email: value } : kind === 'phone' ? { phone: value } : { telegramUsername: value, telegramId: { not: null } };
    return this.prisma.user.findFirst({ where: { ...where, deletedAt: null }, include: INCLUDE });
  }

  findByTelegramId(telegramId: string): Promise<UserWithRelations | null> {
    return this.prisma.user.findFirst({ where: { telegramId, deletedAt: null }, include: INCLUDE });
  }

  async getPublic(id: string) {
    const user = await this.findById(id);
    return user ? toPublicUser(user) : null;
  }
}
