import { Body, Controller, Get, Global, Injectable, Module, Put } from '@nestjs/common';
import { ArrayMaxSize, IsArray, IsString, Length } from 'class-validator';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { Actor, CurrentActor, Public, RecentAuth, RequirePermissions, StaffOnly } from '../common/decorators';
import { IsPhoneNumber, NormalizePhone, TrimString } from '../common/validators';

export interface TelebirrInstructions {
  accountName: string;
  /** Official Mella Telebirr number / merchant short code customers transfer to. */
  accountNumber: string;
  supportPhone: string;
  steps: string[];
}

const DEFAULT_TELEBIRR: TelebirrInstructions = {
  accountName: 'Mella Auctions (set in admin settings)',
  accountNumber: 'Not configured yet',
  supportPhone: '+251900000000',
  steps: [
    'Open Telebirr and choose “Send Money”.',
    'Send the exact amount shown to the official Mella number above. Check the account name before you confirm.',
    'Keep the SMS receipt. Copy the transaction number (for example “CHK1A2B3C4”).',
    'Come back to Mella and submit the transaction number, the phone number you paid from, the amount and the date.',
    'Our finance team checks every transfer by hand. You will be notified when it is verified.',
  ],
};

export class TelebirrSettingsDto {
  @TrimString() @IsString() @Length(3, 100) accountName: string;
  @TrimString() @IsString() @Length(3, 40) accountNumber: string;
  @NormalizePhone() @IsPhoneNumber() supportPhone: string;
  @IsArray() @ArrayMaxSize(10) @IsString({ each: true }) @Length(3, 300, { each: true }) steps: string[];
}

const TELEBIRR_KEY = 'payments.telebirr';

@Injectable()
export class SettingsService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  async telebirr(): Promise<TelebirrInstructions & { configured: boolean }> {
    const row = await this.prisma.systemSetting.findUnique({ where: { key: TELEBIRR_KEY } });
    return row ? { ...(row.value as unknown as TelebirrInstructions), configured: true } : { ...DEFAULT_TELEBIRR, configured: false };
  }

  async setTelebirr(actor: Actor, dto: TelebirrSettingsDto) {
    const before = await this.telebirr();
    return this.prisma.$transaction(async (tx) => {
      const value = { accountName: dto.accountName, accountNumber: dto.accountNumber, supportPhone: dto.supportPhone, steps: dto.steps } as unknown as Prisma.InputJsonValue;
      await tx.systemSetting.upsert({ where: { key: TELEBIRR_KEY }, update: { value, updatedById: actor.id }, create: { key: TELEBIRR_KEY, value, updatedById: actor.id } });
      await this.audit.record(actor, { action: 'settings.telebirr_updated', entityType: 'SystemSetting', entityId: TELEBIRR_KEY, before, after: value }, tx);
      return { ...dto, configured: true };
    });
  }
}

@Controller({ version: '1' })
export class SettingsController {
  constructor(private readonly settings: SettingsService) {}

  /** The official payment instructions are public so customers can read them before registering. */
  @Public()
  @Get('payments/instructions')
  instructions() {
    return this.settings.telebirr();
  }

  @StaffOnly()
  @Get('admin/settings')
  async all() {
    return { telebirr: await this.settings.telebirr() };
  }

  @StaffOnly()
  @RequirePermissions('settings.manage')
  @RecentAuth()
  @Put('admin/settings/telebirr')
  setTelebirr(@CurrentActor() actor: Actor, @Body() dto: TelebirrSettingsDto) {
    return this.settings.setTelebirr(actor, dto);
  }
}

@Global()
@Module({ providers: [SettingsService], controllers: [SettingsController], exports: [SettingsService] })
export class SettingsModule {}
