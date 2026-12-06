import { Body, Controller, Get, HttpCode, Module, Param, ParseUUIDPipe, Patch, Post, Query, Req } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Request } from 'express';
import { IsString, Length } from 'class-validator';
import { Actor, AuthUser, CurrentActor, CurrentUser, RecentAuth, RequirePermissions, StaffOnly } from '../common/decorators';
import { ReasonDto } from '../common/admin-dto';
import { getRequestContext } from '../common/utils/request-context';
import { PaymentsService } from './payments.service';
import { RefundsService } from './refunds.service';
import {
  ApprovePaymentDto, AssignDto, CompleteRefundDto, DecisionNoteDto, PaymentListQuery, RecordTransferDto, RefundApproveDto,
  RefundListQuery, RefundRequestDto, RefundReviewDto, SubmitPaymentDto, UpdatePaymentDto,
} from './dto';

class ReferenceQuery {
  @IsString() @Length(4, 40) reference: string;
}

/** Customer side: submit Telebirr payments and request refunds. */
@Controller({ path: 'me', version: '1' })
export class CustomerPaymentsController {
  constructor(private readonly payments: PaymentsService, private readonly refunds: RefundsService) {}

  @Get('payments')
  list(@CurrentUser() user: AuthUser) {
    return this.payments.mine(user.id);
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('payments')
  submit(@CurrentUser() user: AuthUser, @Body() dto: SubmitPaymentDto, @Req() req: Request) {
    return this.payments.submit(user.id, dto, getRequestContext(req));
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Patch('payments/:id')
  update(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdatePaymentDto, @Req() req: Request) {
    return this.payments.update(user.id, id, dto, getRequestContext(req));
  }

  @Get('refunds')
  myRefunds(@CurrentUser() user: AuthUser) {
    return this.refunds.mine(user.id);
  }

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('refunds')
  requestRefund(@CurrentUser() user: AuthUser, @Body() dto: RefundRequestDto, @Req() req: Request) {
    return this.refunds.request(user.id, dto, getRequestContext(req));
  }
}

@StaffOnly()
@Controller({ path: 'admin/payments', version: '1' })
export class AdminPaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  @RequirePermissions('payments.read')
  @Get()
  list(@CurrentActor() actor: Actor, @Query() q: PaymentListQuery) {
    return this.payments.list(actor, q);
  }

  @RequirePermissions('payments.read')
  @Get('check-reference')
  check(@Query() q: ReferenceQuery) {
    return this.payments.checkReference(q.reference);
  }

  @RequirePermissions('payments.read')
  @Get(':id')
  get(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.payments.get(actor, id);
  }

  @RequirePermissions('payments.verify')
  @HttpCode(200)
  @Post(':id/claim')
  claim(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.payments.claim(actor, id);
  }

  @RequirePermissions('payments.assign')
  @HttpCode(200)
  @Post(':id/assign')
  assign(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AssignDto) {
    return this.payments.assign(actor, id, dto.userId);
  }

  @RequirePermissions('payments.verify')
  @HttpCode(200)
  @Post(':id/release')
  release(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.payments.release(actor, id);
  }

  /** Approving needs both the verification work and the separate approval power. */
  @RequirePermissions('payments.verify', 'payments.approve')
  @RecentAuth()
  @HttpCode(200)
  @Post(':id/approve')
  approve(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ApprovePaymentDto) {
    return this.payments.approve(actor, id, dto);
  }

  @RequirePermissions('payments.verify', 'payments.reject')
  @HttpCode(200)
  @Post(':id/reject')
  reject(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: DecisionNoteDto) {
    return this.payments.reject(actor, id, dto.note);
  }

  @RequirePermissions('payments.verify')
  @HttpCode(200)
  @Post(':id/request-info')
  requestInfo(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: DecisionNoteDto) {
    return this.payments.requestInfo(actor, id, dto.note);
  }

  @RequirePermissions('payments.reopen')
  @HttpCode(200)
  @Post(':id/reopen-request')
  reopen(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReasonDto) {
    return this.payments.requestReopen(actor, id, dto.reason);
  }
}

@StaffOnly()
@Controller({ path: 'admin/refunds', version: '1' })
export class AdminRefundsController {
  constructor(private readonly refunds: RefundsService) {}

  @RequirePermissions('refunds.read')
  @Get()
  list(@CurrentActor() actor: Actor, @Query() q: RefundListQuery) {
    return this.refunds.list(actor, q);
  }

  @RequirePermissions('refunds.read')
  @Get(':id')
  get(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.refunds.get(actor, id);
  }

  @RequirePermissions('refunds.create')
  @Post()
  create(@CurrentActor() actor: Actor, @Body() dto: RefundRequestDto) {
    return this.refunds.createForCustomer(actor, dto);
  }

  @RequirePermissions('refunds.review')
  @HttpCode(200)
  @Post(':id/start-review')
  startReview(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.refunds.startReview(actor, id);
  }

  @RequirePermissions('refunds.review')
  @HttpCode(200)
  @Post(':id/review')
  review(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: RefundReviewDto) {
    return this.refunds.submitReview(actor, id, dto);
  }

  @RequirePermissions('refunds.approve')
  @RecentAuth()
  @HttpCode(200)
  @Post(':id/approve')
  approve(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: RefundApproveDto) {
    return this.refunds.approve(actor, id, dto);
  }

  @RequirePermissions('refunds.approve')
  @HttpCode(200)
  @Post(':id/reject')
  reject(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReasonDto) {
    return this.refunds.reject(actor, id, dto.reason);
  }

  @RequirePermissions('refunds.process')
  @HttpCode(200)
  @Post(':id/start-processing')
  startProcessing(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.refunds.startProcessing(actor, id);
  }

  @RequirePermissions('refunds.process')
  @RecentAuth()
  @HttpCode(200)
  @Post(':id/record-transfer')
  recordTransfer(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: RecordTransferDto) {
    return this.refunds.recordTransfer(actor, id, dto);
  }

  @RequirePermissions('refunds.verify_transfer')
  @RecentAuth()
  @HttpCode(200)
  @Post(':id/complete')
  complete(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CompleteRefundDto) {
    return this.refunds.complete(actor, id, dto);
  }
}

@Module({
  providers: [PaymentsService, RefundsService],
  controllers: [CustomerPaymentsController, AdminPaymentsController, AdminRefundsController],
  exports: [PaymentsService, RefundsService],
})
export class PaymentsModule {}
