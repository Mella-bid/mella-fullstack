import { Controller, Get, Query } from '@nestjs/common';
import { ActivityService } from './activity.service';
import { AuthUser, CurrentUser } from '../common/decorators';
import { PaginationDto } from '../common/pagination.dto';

@Controller({ path: 'activity', version: '1' })
export class ActivityController {
  constructor(private readonly activity: ActivityService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Query() q: PaginationDto) {
    return this.activity.list(user.id, q.page, q.limit);
  }
}
