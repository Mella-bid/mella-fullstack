import { Body, Controller, Delete, Get, HttpCode, Injectable, Module, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { AnnouncementType, Prisma } from '@prisma/client';
import { IsBoolean, IsDate, IsEnum, IsOptional, IsString, Length, ValidateIf } from 'class-validator';
import { PrismaService } from '../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { Actor, CurrentActor, Public, RequirePermissions, StaffOnly } from '../common/decorators';
import { ToDate } from '../common/admin-dto';
import { TrimString } from '../common/validators';
import { invalid, notFound } from '../common/errors';

const MESSAGE = { min: 5, max: 280 };
/** At most this many notices show at once, most severe first. */
const MAX_ACTIVE = 3;
/** Every visitor polls the active list; a few seconds of caching keeps that off the database. */
const CACHE_MS = 5_000;
const SEVERITY: Record<AnnouncementType, number> = { EMERGENCY: 0, WARNING: 1, INFO: 2, SUCCESS: 3 };

export class CreateAnnouncementDto {
  @IsEnum(AnnouncementType, { message: 'Choose emergency, warning, information or success.' }) type: AnnouncementType;
  @TrimString() @IsString() @Length(MESSAGE.min, MESSAGE.max, { message: `Write between ${MESSAGE.min} and ${MESSAGE.max} characters.` }) message: string;
  @IsOptional() @TrimString() @ValidateIf((_, v) => v !== '' && v !== null) @IsString() @Length(MESSAGE.min, MESSAGE.max, { message: `Write between ${MESSAGE.min} and ${MESSAGE.max} characters, or leave it empty.` })
  messageAm?: string | null;
  /** Empty or null: shown until it is unpublished. */
  @IsOptional() @ValidateIf((_, v) => v !== null) @ToDate() @IsDate({ message: 'Enter a valid date and time.' }) expiresAt?: Date | null;
  /** Publish straight away instead of saving a draft. */
  @IsOptional() @IsBoolean() publish?: boolean;
}

export class UpdateAnnouncementDto {
  @IsOptional() @IsEnum(AnnouncementType, { message: 'Choose emergency, warning, information or success.' }) type?: AnnouncementType;
  @IsOptional() @TrimString() @IsString() @Length(MESSAGE.min, MESSAGE.max, { message: `Write between ${MESSAGE.min} and ${MESSAGE.max} characters.` }) message?: string;
  @IsOptional() @TrimString() @ValidateIf((_, v) => v !== '' && v !== null) @IsString() @Length(MESSAGE.min, MESSAGE.max, { message: `Write between ${MESSAGE.min} and ${MESSAGE.max} characters, or leave it empty.` })
  messageAm?: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @ToDate() @IsDate({ message: 'Enter a valid date and time.' }) expiresAt?: Date | null;
}

type Row = Prisma.AnnouncementGetPayload<{ include: { createdBy: { select: { fullName: true } }; updatedBy: { select: { fullName: true } } } }>;

/** DRAFT: saved, not shown. LIVE: shown to everyone. EXPIRED: published, but past its end time. */
export function announcementStatus(a: Pick<Row, 'isPublished' | 'expiresAt'>, now = new Date()): 'DRAFT' | 'LIVE' | 'EXPIRED' {
  if (!a.isPublished) return 'DRAFT';
  return a.expiresAt && a.expiresAt <= now ? 'EXPIRED' : 'LIVE';
}

const futureOrNull = (d: Date | null | undefined) => {
  if (d && d.getTime() <= Date.now()) throw invalid('The end time must be in the future.', 'VALIDATION_FAILED', { expiresAt: ['Choose a time in the future.'] });
};
const blankToNull = (v: string | null | undefined) => (v === undefined ? undefined : v?.trim() ? v.trim() : null);

@Injectable()
export class AnnouncementsService {
  private cache: { at: number; items: ReturnType<AnnouncementsService['publicView']>[] } | null = null;
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  private publicView(a: Pick<Row, 'id' | 'type' | 'message' | 'messageAm' | 'expiresAt' | 'updatedAt'>) {
    // `version` changes on every edit, so a dismissed notice comes back if its wording changes.
    return { id: a.id, type: a.type, message: a.message, messageAm: a.messageAm, expiresAt: a.expiresAt, version: a.updatedAt.getTime().toString(36) };
  }

  private adminView(a: Row) {
    return { ...a, status: announcementStatus(a), createdBy: a.createdBy?.fullName ?? null, updatedBy: a.updatedBy?.fullName ?? null };
  }

  private readonly include = { createdBy: { select: { fullName: true } }, updatedBy: { select: { fullName: true } } } as const;

  /** What visitors see right now: published, not expired, most severe first. */
  async active() {
    if (this.cache && Date.now() - this.cache.at < CACHE_MS) return this.cache.items;
    const now = new Date();
    const rows = await this.prisma.announcement.findMany({
      where: { isPublished: true, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
      orderBy: { publishedAt: 'desc' }, take: 20,
    });
    const items = rows.sort((x, y) => SEVERITY[x.type] - SEVERITY[y.type]).slice(0, MAX_ACTIVE).map((a) => this.publicView(a));
    this.cache = { at: Date.now(), items };
    return items;
  }

  async list() {
    const rows = await this.prisma.announcement.findMany({ include: this.include, orderBy: [{ isPublished: 'desc' }, { updatedAt: 'desc' }], take: 100 });
    return rows.map((a) => this.adminView(a));
  }

  private async get(id: string) {
    const a = await this.prisma.announcement.findUnique({ where: { id }, include: this.include });
    if (!a) throw notFound('Announcement');
    return a;
  }

  private done<T>(value: T) { this.cache = null; return value; }

  async create(actor: Actor, dto: CreateAnnouncementDto) {
    futureOrNull(dto.expiresAt);
    const publish = !!dto.publish;
    return this.prisma.$transaction(async (tx) => {
      const a = await tx.announcement.create({
        data: {
          type: dto.type, message: dto.message, messageAm: blankToNull(dto.messageAm) ?? null, expiresAt: dto.expiresAt ?? null,
          isPublished: publish, publishedAt: publish ? new Date() : null, createdById: actor.id, updatedById: actor.id,
        },
        include: this.include,
      });
      await this.audit.record(actor, { action: publish ? 'announcement.published' : 'announcement.created', entityType: 'Announcement', entityId: a.id, after: a }, tx);
      return this.done(this.adminView(a));
    });
  }

  async update(actor: Actor, id: string, dto: UpdateAnnouncementDto) {
    const before = await this.get(id);
    if (dto.expiresAt !== undefined) futureOrNull(dto.expiresAt);
    return this.prisma.$transaction(async (tx) => {
      const a = await tx.announcement.update({
        where: { id },
        data: { type: dto.type, message: dto.message, messageAm: blankToNull(dto.messageAm), expiresAt: dto.expiresAt === undefined ? undefined : dto.expiresAt, updatedById: actor.id },
        include: this.include,
      });
      await this.audit.record(actor, { action: 'announcement.updated', entityType: 'Announcement', entityId: id, before, after: a }, tx);
      return this.done(this.adminView(a));
    });
  }

  async setPublished(actor: Actor, id: string, publish: boolean) {
    const before = await this.get(id);
    if (publish && before.expiresAt && before.expiresAt <= new Date()) {
      throw invalid('This announcement has already ended. Change or clear its end time first.', 'ANNOUNCEMENT_EXPIRED');
    }
    return this.prisma.$transaction(async (tx) => {
      const a = await tx.announcement.update({
        where: { id },
        data: { isPublished: publish, publishedAt: publish ? new Date() : before.publishedAt, updatedById: actor.id },
        include: this.include,
      });
      await this.audit.record(actor, { action: publish ? 'announcement.published' : 'announcement.unpublished', entityType: 'Announcement', entityId: id, before, after: a }, tx);
      return this.done(this.adminView(a));
    });
  }

  async remove(actor: Actor, id: string) {
    const before = await this.get(id);
    await this.prisma.$transaction(async (tx) => {
      await tx.announcement.delete({ where: { id } });
      await this.audit.record(actor, { action: 'announcement.deleted', entityType: 'Announcement', entityId: id, before }, tx);
    });
    return this.done({ ok: true });
  }
}

@Controller({ version: '1' })
export class AnnouncementsController {
  constructor(private readonly announcements: AnnouncementsService) {}

  /** The banner's data: public, polled by every page. */
  @Public()
  @Get('announcements')
  active() {
    return this.announcements.active();
  }

  @StaffOnly() @RequirePermissions('announcements.manage')
  @Get('admin/announcements')
  list() {
    return this.announcements.list();
  }

  @StaffOnly() @RequirePermissions('announcements.manage')
  @Post('admin/announcements')
  create(@CurrentActor() actor: Actor, @Body() dto: CreateAnnouncementDto) {
    return this.announcements.create(actor, dto);
  }

  @StaffOnly() @RequirePermissions('announcements.manage')
  @Patch('admin/announcements/:id')
  update(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateAnnouncementDto) {
    return this.announcements.update(actor, id, dto);
  }

  @StaffOnly() @RequirePermissions('announcements.manage')
  @Post('admin/announcements/:id/publish') @HttpCode(200)
  publish(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.announcements.setPublished(actor, id, true);
  }

  @StaffOnly() @RequirePermissions('announcements.manage')
  @Post('admin/announcements/:id/unpublish') @HttpCode(200)
  unpublish(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.announcements.setPublished(actor, id, false);
  }

  @StaffOnly() @RequirePermissions('announcements.manage')
  @Delete('admin/announcements/:id')
  remove(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.announcements.remove(actor, id);
  }
}

@Module({ providers: [AnnouncementsService], controllers: [AnnouncementsController] })
export class AnnouncementsModule {}
