import { Type } from 'class-transformer';
import {
  ArrayMaxSize, IsArray, IsBoolean, IsDate, IsEnum, IsIn, IsInt, IsOptional, IsString, IsUUID, Length, Max, MaxLength, Min, ValidateNested,
} from 'class-validator';
import { ItemCondition } from '@prisma/client';
import { IsBirr, Note, ToDate } from '../common/admin-dto';
import { PaginationDto } from '../common/pagination.dto';
import { CleanTranslations, IsTranslations, type ContentTranslations } from '../common/content-i18n';
import { TrimString } from '../common/validators';

class SpecDto {
  @TrimString() @IsString() @Length(1, 60) label: string;
  @TrimString() @IsString() @Length(1, 200) value: string;
}

/** Used for create (service checks required fields) and update (any subset). */
export class AuctionInputDto {
  @IsOptional() @TrimString() @IsString() @Length(3, 120) title?: string;
  @IsOptional() @TrimString() @IsString() @Length(10, 300) summary?: string;
  @IsOptional() @TrimString() @IsString() @Length(20, 10_000) description?: string;
  @IsOptional() @IsUUID() categoryId?: string | null;
  @IsOptional() @IsEnum(ItemCondition) condition?: ItemCondition;
  @IsOptional() @IsArray() @ArrayMaxSize(30) @ValidateNested({ each: true }) @Type(() => SpecDto) specifications?: SpecDto[];
  @IsOptional() @TrimString() @IsString() @MaxLength(120) location?: string;
  @IsOptional() @IsBirr(1) startingBid?: number;
  @IsOptional() @IsBirr(1) minIncrement?: number;
  @IsOptional() @IsBirr(0) registrationFee?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100_000) registrationGoal?: number;
  @IsOptional() @ToDate() @IsDate() registrationClosesAt?: Date | null;
  @IsOptional() @IsBoolean() requireEligibilityReview?: boolean;
  @IsOptional() @ToDate() @IsDate() startsAt?: Date;
  @IsOptional() @ToDate() @IsDate() endsAt?: Date;
  /** Title, summary and description in other languages. */
  @IsOptional() @CleanTranslations(['title', 'summary', 'description']) @IsTranslations({ title: 120, summary: 300, description: 10_000 })
  translations?: ContentTranslations;
}

export const REQUIRED_ON_CREATE: (keyof AuctionInputDto)[] = [
  'title', 'summary', 'description', 'startingBid', 'minIncrement', 'registrationFee', 'registrationGoal', 'startsAt', 'endsAt',
];

export class AuctionListQuery extends PaginationDto {
  @IsOptional() @TrimString() @IsString() @MaxLength(120) q?: string;
  @IsOptional() @IsString() @MaxLength(40) status?: string;
  @IsOptional() @IsUUID() categoryId?: string;
}

export class PublicAuctionQuery extends PaginationDto {
  @IsOptional() @IsIn(['upcoming', 'live', 'ended', 'all']) phase?: 'upcoming' | 'live' | 'ended' | 'all';
  @IsOptional() @IsUUID() categoryId?: string;
  @IsOptional() @TrimString() @IsString() @MaxLength(120) q?: string;
}

export class ReasonInputDto {
  @Note(5, 1000) reason: string;
}

export class ResumeDto {
  @IsOptional() @ToDate() @IsDate() endsAt?: Date;
  /** Title, summary and description in other languages. */
  @IsOptional() @CleanTranslations(['title', 'summary', 'description']) @IsTranslations({ title: 120, summary: 300, description: 10_000 })
  translations?: ContentTranslations;
}

export class ImageOrderDto {
  @IsArray() @ArrayMaxSize(20) @IsUUID('4', { each: true }) imageIds: string[];
}

export class CategoryDto {
  @TrimString() @IsString() @Length(2, 60) name: string;
  @IsOptional() @TrimString() @IsString() @MaxLength(300) description?: string;
  @IsOptional() @CleanTranslations(['name', 'description']) @IsTranslations({ name: 60, description: 300 })
  translations?: ContentTranslations;
}

export class PlaceBidDto {
  @IsBirr(1) amount: number;
}

export class EligibilityDto {
  @IsOptional() @Note(0, 1000) note?: string;
}

export class DisputeInputDto {
  @IsUUID() auctionId: string;
  @IsOptional() @IsUUID() bidId?: string;
  @TrimString() @IsString() @Length(5, 120) subject: string;
  @TrimString() @IsString() @Length(20, 3000) description: string;
}

export class ResolveDisputeDto {
  @Note(10, 3000) resolution: string;
}
