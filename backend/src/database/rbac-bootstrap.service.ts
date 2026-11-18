import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { PrismaService } from './prisma.service';
import { seedRbac } from './rbac';

@Injectable()
export class RbacBootstrapService implements OnApplicationBootstrap {
  constructor(private readonly prisma: PrismaService) {}
  async onApplicationBootstrap() {
    await seedRbac(this.prisma);
  }
}
