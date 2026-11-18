import { Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Req } from '@nestjs/common';
import { Request } from 'express';
import { SessionsService } from './sessions.service';
import { AuthUser, CurrentUser } from '../common/decorators';
import { getRequestContext } from '../common/utils/request-context';

@Controller({ path: 'sessions', version: '1' })
export class SessionsController {
  constructor(private readonly sessions: SessionsService) {}

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.sessions.list(user.id, user.sessionId);
  }

  @Post('revoke-others')
  @HttpCode(200)
  revokeOthers(@CurrentUser() user: AuthUser, @Req() req: Request) {
    return this.sessions.revokeOthers(user.id, user.sessionId, getRequestContext(req));
  }

  @Delete(':id')
  revoke(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    return this.sessions.revokeOne(user.id, id, getRequestContext(req));
  }
}
