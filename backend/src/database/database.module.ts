import { Global, Module } from '@nestjs/common';
import { PrismaService } from './prisma.service';
import { RbacBootstrapService } from './rbac-bootstrap.service';

@Global()
@Module({ providers: [PrismaService, RbacBootstrapService], exports: [PrismaService] })
export class DatabaseModule {}
