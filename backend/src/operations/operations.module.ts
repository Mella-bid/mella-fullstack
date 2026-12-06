import { Body, Controller, Get, Injectable, Module, Param, ParseUUIDPipe, Patch, Post, Query, Res } from '@nestjs/common';
import { Prisma, UserStatus } from '@prisma/client';
import { Response } from 'express';
import { IsDate, IsEnum, IsOptional } from 'class-validator';
import { PrismaService } from '../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { Actor, CurrentActor, RecentAuth, RequirePermissions, StaffOnly } from '../common/decorators';
import { AdminListQuery, Note, ToDate } from '../common/admin-dto';
import { assertNotSelf, forbid, notFound, page, statusFilter } from '../common/errors';
import { has } from '../access/access.types';
import { AccessService } from '../access/access.service';
import { DashboardService } from './dashboard.service';
import { CreateTaskDto, TaskCommentDto, TaskListQuery, TasksService, UpdateTaskDto } from './tasks.service';
import { AuctionsModule } from '../auctions/auctions.module';
import { BiddingService } from '../auctions/bidding.service';
import { notice } from '../notifications/messages';

class RangeQuery {
  @IsOptional() @ToDate() @IsDate() from?: Date;
  @IsOptional() @ToDate() @IsDate() to?: Date;
}

class CustomerStatusDto {
  @IsEnum(UserStatus) status: UserStatus;
  @Note(5, 500) reason: string;
}

const customerWhere: Prisma.UserWhereInput = { deletedAt: null, roles: { every: { role: { level: 'CUSTOMER' } } } };

@Injectable()
export class CustomersService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService, private readonly access: AccessService, private readonly bidding: BiddingService) {}

  async list(q: AdminListQuery) {
    const where: Prisma.UserWhereInput = {
      ...customerWhere,
      ...(q.status ? { status: statusFilter(q.status, UserStatus) } : {}),
      ...(q.q ? { OR: [{ fullName: { contains: q.q, mode: 'insensitive' } }, { email: { contains: q.q, mode: 'insensitive' } }, { phone: { contains: q.q } }] } : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where, orderBy: { createdAt: 'desc' }, skip: (q.page - 1) * q.limit, take: q.limit,
        select: { id: true, fullName: true, email: true, phone: true, telegramUsername: true, status: true, createdAt: true, lastLoginAt: true, _count: { select: { registrations: true, bids: true } } },
      }),
      this.prisma.user.count({ where }),
    ]);
    return page(items, total, q.page, q.limit);
  }

  /** Sections appear only for staff permitted to see them (support sees no money details unless granted). */
  async get(actor: Actor, id: string) {
    const user = await this.prisma.user.findFirst({
      where: { id, ...customerWhere },
      select: {
        id: true, fullName: true, email: true, phone: true, telegramUsername: true, status: true, createdAt: true, lastLoginAt: true, emailVerifiedAt: true, phoneVerifiedAt: true,
        registrations: { orderBy: { createdAt: 'desc' }, select: { id: true, status: true, outcome: true, bidderNumber: true, createdAt: true, auction: { select: { id: true, title: true, status: true } } } },
        _count: { select: { bids: true } },
      },
    });
    if (!user) throw notFound('Customer');
    const [payments, refunds, disputes] = await Promise.all([
      has(actor, 'payments.read') ? this.prisma.payment.findMany({ where: { userId: id }, orderBy: { createdAt: 'desc' }, select: { id: true, category: true, status: true, submittedAmount: true, reference: true, senderPhone: true, createdAt: true, auction: { select: { title: true } } } }) : null,
      has(actor, 'refunds.read') ? this.prisma.refund.findMany({ where: { userId: id }, orderBy: { createdAt: 'desc' }, select: { id: true, status: true, requestedAmount: true, approvedAmount: true, createdAt: true } }) : null,
      has(actor, 'disputes.read') ? this.prisma.bidDispute.findMany({ where: { raisedById: id }, orderBy: { createdAt: 'desc' }, select: { id: true, subject: true, status: true, createdAt: true } }) : null,
    ]);
    return { ...user, payments, refunds, disputes };
  }

  async setStatus(actor: Actor, id: string, dto: CustomerStatusDto) {
    assertNotSelf(actor.id, id, 'your own account status');
    const target = await this.prisma.user.findFirst({ where: { id, ...customerWhere }, select: { id: true, status: true } });
    if (!target) throw notFound('Customer');
    if ((await this.access.profile(id)).level !== 'CUSTOMER') throw forbid('Use staff management for staff accounts.');
    return this.prisma.$transaction(async (tx) => {
      const u = await tx.user.update({ where: { id }, data: { status: dto.status }, select: { id: true, status: true } });
      let bidsVoided = 0;
      if (dto.status !== 'ACTIVE') {
        await tx.session.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date(), revokedReason: 'account_status_changed' } });
        // A suspended customer cannot win: their bids in auctions without a final result are voided.
        bidsVoided = await this.bidding.voidBidsOfInactiveCustomer(tx, id, actor, dto.reason);
      }
      await this.audit.record(actor, { action: 'customer.status_changed', entityType: 'User', entityId: id, departmentKey: 'REGISTRATION', before: { status: target.status }, after: { status: dto.status }, metadata: { reason: dto.reason, bidsVoided } }, tx);
      await tx.notification.create({ data: { userId: id, type: 'ACCOUNT', ...notice(dto.status === 'ACTIVE' ? 'account.reactivated' : 'account.suspended', { reason: dto.reason }) } });
      return { ...u, bidsVoided };
    }, { timeout: 20_000 });
  }
}

@StaffOnly()
@Controller({ path: 'admin', version: '1' })
export class OperationsController {
  constructor(private readonly dashboard: DashboardService, private readonly tasks: TasksService, private readonly customers: CustomersService) {}

  @Get('dashboard')
  overview(@CurrentActor() actor: Actor) {
    return this.dashboard.overview(actor);
  }

  @RequirePermissions('reports.read')
  @Get('reports/summary')
  summary(@Query() q: RangeQuery) {
    return this.dashboard.financeSummary(q.from, q.to);
  }

  @RequirePermissions('reports.read')
  @Get('reports/payments.csv')
  async csv(@Query() q: RangeQuery, @Res() res: Response) {
    const csv = await this.dashboard.paymentsCsv(q.from, q.to);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="mella-payments-${new Date().toISOString().slice(0, 10)}.csv"`);
    res.setHeader('Cache-Control', 'no-store');
    res.send(`﻿${csv}`);
  }

  @Get('tasks')
  listTasks(@CurrentActor() actor: Actor, @Query() q: TaskListQuery) {
    return this.tasks.list(actor, q);
  }

  @Get('tasks/:id')
  getTask(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.tasks.get(actor, id);
  }

  @RequirePermissions('tasks.manage')
  @Post('tasks')
  createTask(@CurrentActor() actor: Actor, @Body() dto: CreateTaskDto) {
    return this.tasks.create(actor, dto);
  }

  @Patch('tasks/:id')
  updateTask(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateTaskDto) {
    return this.tasks.update(actor, id, dto);
  }

  @Post('tasks/:id/comments')
  comment(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: TaskCommentDto) {
    return this.tasks.comment(actor, id, dto.note);
  }

  @RequirePermissions('customers.read')
  @Get('customers')
  listCustomers(@Query() q: AdminListQuery) {
    return this.customers.list(q);
  }

  @RequirePermissions('customers.read')
  @Get('customers/:id')
  getCustomer(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.customers.get(actor, id);
  }

  @RequirePermissions('customers.manage')
  @RecentAuth()
  @Patch('customers/:id/status')
  customerStatus(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CustomerStatusDto) {
    return this.customers.setStatus(actor, id, dto);
  }
}

@Module({ imports: [AuctionsModule], providers: [DashboardService, TasksService, CustomersService], controllers: [OperationsController] })
export class OperationsModule {}
