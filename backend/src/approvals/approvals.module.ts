import { Body, Controller, Get, Global, HttpCode, Module, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { Actor, CurrentActor, RecentAuth, StaffOnly } from '../common/decorators';
import { AdminListQuery, OptionalNoteDto } from '../common/admin-dto';
import { ApprovalsService } from './approvals.service';

@StaffOnly()
@Controller({ path: 'admin/approvals', version: '1' })
export class ApprovalsController {
  constructor(private readonly approvals: ApprovalsService) {}

  @Get()
  list(@CurrentActor() actor: Actor, @Query() q: AdminListQuery) {
    return this.approvals.list(actor, q);
  }

  /** Light count for the admin menu badge (instead of loading the whole dashboard on every page). */
  @Get('pending-count')
  async pendingCount(@CurrentActor() actor: Actor) {
    return { count: await this.approvals.pendingCount(actor) };
  }

  @RecentAuth()
  @HttpCode(200)
  @Post(':id/approve')
  approve(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: OptionalNoteDto) {
    return this.approvals.decide(actor, id, true, dto.note);
  }

  @HttpCode(200)
  @Post(':id/reject')
  reject(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: OptionalNoteDto) {
    return this.approvals.decide(actor, id, false, dto.note);
  }

  @HttpCode(200)
  @Post(':id/cancel')
  cancel(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.approvals.cancel(actor, id);
  }
}

@Global()
@Module({ providers: [ApprovalsService], controllers: [ApprovalsController], exports: [ApprovalsService] })
export class ApprovalsModule {}
