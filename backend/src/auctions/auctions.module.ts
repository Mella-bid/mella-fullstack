import {
  Body, Controller, Delete, Get, Headers, HttpCode, Module, Param, ParseUUIDPipe, Patch, Post, Put, Query, Req, Res, UploadedFiles, UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { Request, Response } from 'express';
import { IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { Actor, AuthUser, CurrentActor, CurrentUser, Public, RecentAuth, RequireAnyPermission, RequirePermissions, StaffOnly } from '../common/decorators';
import { getRequestContext } from '../common/utils/request-context';
import { PaginationDto } from '../common/pagination.dto';
import { UploadedImage } from '../common/images';
import { PaymentsModule } from '../payments/payments.module';
import { AuctionsService } from './auctions.service';
import { BiddingService } from './bidding.service';
import { AuctionSchedulerService } from './scheduler.service';
import {
  AuctionInputDto, AuctionListQuery, CategoryDto, DisputeInputDto, EligibilityDto, ImageOrderDto, PlaceBidDto, PublicAuctionQuery,
  ReasonInputDto, ResolveDisputeDto, ResumeDto,
} from './dto';
import { requestLanguage } from '../common/content-i18n';

class RegistrationQuery extends PaginationDto {
  @IsOptional() @IsString() @MaxLength(40) status?: string;
  @IsOptional() @IsUUID() auctionId?: string;
  @IsOptional() @IsString() @MaxLength(80) q?: string;
}

class StatusQuery extends PaginationDto {
  @IsOptional() @IsString() @MaxLength(40) status?: string;
}

function sendImage(res: Response, img: { file: string; mime: string }, cache: string) {
  res.setHeader('Content-Type', img.mime);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', cache);
  res.sendFile(img.file);
}

// ------------------------------------------------------------------ public

@Public()
@Controller({ path: 'auctions', version: '1' })
export class PublicAuctionsController {
  constructor(private readonly bidding: BiddingService, private readonly auctions: AuctionsService) {}

  // Titles, summaries and category names come back in the language the site is shown in (X-Mella-Lang).
  @Get()
  list(@Query() q: PublicAuctionQuery, @Headers('x-mella-lang') lang?: string) {
    return this.bidding.listPublic(q, requestLanguage(lang));
  }

  @Get('categories')
  categories(@Headers('x-mella-lang') lang?: string) {
    return this.auctions.listCategories(requestLanguage(lang));
  }

  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string, @Headers('x-mella-lang') lang?: string) {
    return this.bidding.getPublic(id, requestLanguage(lang));
  }

  @Get(':id/bids')
  bids(@Param('id', ParseUUIDPipe) id: string) {
    return this.bidding.publicBids(id);
  }

  @Get(':id/images/:imageId')
  async image(@Param('id', ParseUUIDPipe) id: string, @Param('imageId', ParseUUIDPipe) imageId: string, @Res() res: Response) {
    sendImage(res, await this.auctions.image(id, imageId, true), 'public, max-age=3600');
  }
}

// ------------------------------------------------------------------ customer

@Controller({ version: '1' })
export class CustomerAuctionsController {
  constructor(private readonly bidding: BiddingService) {}

  @Get('me/registrations')
  registrations(@CurrentUser() user: AuthUser, @Headers('x-mella-lang') lang?: string) {
    return this.bidding.myRegistrations(user.id, requestLanguage(lang));
  }

  @Get('me/auctions/:id')
  standing(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.bidding.myStanding(user.id, id);
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('auctions/:id/register')
  register(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    return this.bidding.register(user.id, id, getRequestContext(req));
  }

  @HttpCode(200)
  @Post('auctions/:id/withdraw')
  withdraw(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    return this.bidding.withdraw(user.id, id, getRequestContext(req));
  }

  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post('auctions/:id/bids')
  bid(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: PlaceBidDto, @Req() req: Request) {
    return this.bidding.placeBid(user.id, id, dto.amount, getRequestContext(req));
  }

  @Get('me/bids')
  myBids(@CurrentUser() user: AuthUser) {
    return this.bidding.myBids(user.id);
  }

  @Get('me/disputes')
  myDisputes(@CurrentUser() user: AuthUser) {
    return this.bidding.myDisputes(user.id);
  }

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('me/disputes')
  dispute(@CurrentUser() user: AuthUser, @Body() dto: DisputeInputDto, @Req() req: Request) {
    return this.bidding.openDispute(user.id, dto, getRequestContext(req));
  }
}

// ------------------------------------------------------------------ admin

@StaffOnly()
@Controller({ path: 'admin/auctions', version: '1' })
export class AdminAuctionsController {
  constructor(private readonly auctions: AuctionsService, private readonly bidding: BiddingService) {}

  @RequirePermissions('auctions.read')
  @Get()
  list(@Query() q: AuctionListQuery) {
    return this.auctions.list(q);
  }

  @RequirePermissions('auctions.create')
  @Post()
  create(@CurrentActor() actor: Actor, @Body() dto: AuctionInputDto) {
    return this.auctions.create(actor, dto);
  }

  @RequireAnyPermission('auctions.read', 'bids.read')
  @Get('recent-bids')
  recentBids() {
    return this.bidding.recentBids();
  }

  @RequirePermissions('auctions.read')
  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.auctions.get(id);
  }

  @RequirePermissions('auctions.edit')
  @Patch(':id')
  update(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AuctionInputDto) {
    return this.auctions.update(actor, id, dto);
  }

  @RequirePermissions('auctions.edit')
  @Post(':id/images')
  @UseInterceptors(FilesInterceptor('images', 12, { limits: { fileSize: 8 * 1024 * 1024, files: 12 } }))
  addImages(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @UploadedFiles() files: UploadedImage[]) {
    return this.auctions.addImages(actor, id, files);
  }

  @RequirePermissions('auctions.edit')
  @Put(':id/images/order')
  reorder(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ImageOrderDto) {
    return this.auctions.reorderImages(actor, id, dto.imageIds);
  }

  @RequirePermissions('auctions.edit')
  @Delete(':id/images/:imageId')
  removeImage(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Param('imageId', ParseUUIDPipe) imageId: string) {
    return this.auctions.removeImage(actor, id, imageId);
  }

  @RequirePermissions('auctions.read')
  @Get(':id/images/:imageId')
  async image(@Param('id', ParseUUIDPipe) id: string, @Param('imageId', ParseUUIDPipe) imageId: string, @Res() res: Response) {
    sendImage(res, await this.auctions.image(id, imageId, false), 'private, max-age=300');
  }

  @RequirePermissions('auctions.publish')
  @HttpCode(200)
  @Post(':id/publish')
  publish(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.auctions.publish(actor, id);
  }

  @RequirePermissions('auctions.publish')
  @HttpCode(200)
  @Post(':id/open')
  open(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.auctions.openBidding(actor, id);
  }

  @RequirePermissions('auctions.control')
  @HttpCode(200)
  @Post(':id/pause')
  pause(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReasonInputDto) {
    return this.auctions.pause(actor, id, dto.reason);
  }

  @RequirePermissions('auctions.control')
  @HttpCode(200)
  @Post(':id/resume')
  resume(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ResumeDto) {
    return this.auctions.resume(actor, id, dto.endsAt);
  }

  @RequirePermissions('auctions.control')
  @HttpCode(200)
  @Post(':id/close')
  close(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReasonInputDto) {
    return this.auctions.close(actor, id, dto.reason);
  }

  @RequirePermissions('auctions.results')
  @RecentAuth()
  @HttpCode(200)
  @Post(':id/finalize')
  finalize(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.auctions.finalize(actor, id);
  }

  @RequirePermissions('auctions.cancel')
  @HttpCode(200)
  @Post(':id/cancel')
  cancel(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReasonInputDto) {
    return this.auctions.requestCancel(actor, id, dto.reason);
  }

  @RequirePermissions('bids.read')
  @Get(':id/bids')
  bids(@Param('id', ParseUUIDPipe) id: string, @Query() q: PaginationDto) {
    return this.bidding.adminBids(id, q);
  }
}

@StaffOnly()
@Controller({ path: 'admin', version: '1' })
export class AdminAuctionOpsController {
  constructor(private readonly auctions: AuctionsService, private readonly bidding: BiddingService) {}

  @RequirePermissions('categories.manage')
  @Get('categories')
  categories() {
    return this.auctions.listCategories();
  }

  @RequirePermissions('categories.manage')
  @Post('categories')
  createCategory(@CurrentActor() actor: Actor, @Body() dto: CategoryDto) {
    return this.auctions.createCategory(actor, dto);
  }

  @RequirePermissions('categories.manage')
  @Patch('categories/:id')
  updateCategory(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CategoryDto) {
    return this.auctions.updateCategory(actor, id, dto);
  }

  @RequirePermissions('categories.manage')
  @Delete('categories/:id')
  deleteCategory(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.auctions.deleteCategory(actor, id);
  }

  @RequirePermissions('registrations.read')
  @Get('registrations')
  registrations(@CurrentActor() actor: Actor, @Query() q: RegistrationQuery) {
    return this.bidding.adminRegistrations(actor, q);
  }

  @RequirePermissions('registrations.approve')
  @HttpCode(200)
  @Post('registrations/:id/approve')
  approveRegistration(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: EligibilityDto) {
    return this.bidding.decideEligibility(actor, id, true, dto.note);
  }

  @RequirePermissions('registrations.approve')
  @HttpCode(200)
  @Post('registrations/:id/reject')
  rejectRegistration(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: EligibilityDto) {
    return this.bidding.decideEligibility(actor, id, false, dto.note);
  }

  @RequirePermissions('bids.void')
  @HttpCode(200)
  @Post('bids/:id/void-request')
  voidBid(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReasonInputDto) {
    return this.bidding.requestVoid(actor, id, dto.reason);
  }

  @RequirePermissions('disputes.read')
  @Get('disputes')
  disputes(@CurrentActor() actor: Actor, @Query() q: StatusQuery) {
    return this.bidding.adminDisputes(actor, q);
  }

  @RequirePermissions('disputes.manage')
  @HttpCode(200)
  @Post('disputes/:id/claim')
  claimDispute(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.bidding.claimDispute(actor, id);
  }

  @RequirePermissions('disputes.manage')
  @HttpCode(200)
  @Post('disputes/:id/resolve')
  resolveDispute(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ResolveDisputeDto) {
    return this.bidding.closeDispute(actor, id, true, dto.resolution);
  }

  @RequirePermissions('disputes.manage')
  @HttpCode(200)
  @Post('disputes/:id/dismiss')
  dismissDispute(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ResolveDisputeDto) {
    return this.bidding.closeDispute(actor, id, false, dto.resolution);
  }
}

@Module({
  imports: [PaymentsModule],
  providers: [AuctionsService, BiddingService, AuctionSchedulerService],
  controllers: [PublicAuctionsController, CustomerAuctionsController, AdminAuctionsController, AdminAuctionOpsController],
  exports: [AuctionsService, BiddingService, AuctionSchedulerService],
})
export class AuctionsModule {}
