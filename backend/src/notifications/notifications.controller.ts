import { Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { IsIn, IsOptional } from 'class-validator';
import { NotificationsService } from './notifications.service';
import { AuthUser, CurrentUser } from '../common/decorators';
import { PaginationDto } from '../common/pagination.dto';
import { SUPPORTED_LANGUAGES } from '../common/validators';
import type { Language } from '../common/validators';

class NotificationsQuery extends PaginationDto {
  /** Language to show them in. */
  @IsOptional() @IsIn(SUPPORTED_LANGUAGES) lang?: Language;
}

@Controller({ path: 'notifications', version: '1' })
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Query() q: NotificationsQuery) {
    return this.notifications.list(user.id, q.page, q.limit, q.lang);
  }

  @Post('read-all')
  @HttpCode(200)
  readAll(@CurrentUser() user: AuthUser) {
    return this.notifications.markAllRead(user.id);
  }

  @Post(':id/read')
  @HttpCode(200)
  read(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.notifications.markRead(user.id, id);
  }
}
