import { Transform, Type } from 'class-transformer';
import { IsDate, IsIn, IsInt, IsNumber, IsOptional, IsString, IsUUID, Length, Max, MaxLength, Min } from 'class-validator';
import { PaginationDto } from './pagination.dto';
import { TrimString } from './validators';

/** Money in birr: positive, at most two decimals, capped well above any real auction.
 *  `coerce: false` accepts JSON numbers only (no "1e3"-style strings), for customer-facing amounts. */
export const IsBirr = (min = 1, coerce = true) => (target: object, key: string) => {
  if (coerce) Type(() => Number)(target, key);
  IsNumber({ maxDecimalPlaces: 2, allowNaN: false, allowInfinity: false }, { message: 'Enter an amount in birr, with at most two decimals.' })(target, key);
  Min(min, { message: `The amount must be at least ${min} birr.` })(target, key);
  Max(100_000_000, { message: 'That amount is too large.' })(target, key);
};

export const Note = (min = 0, max = 2000) => (target: object, key: string) => {
  TrimString()(target, key);
  IsString()(target, key);
  Length(min, max, { message: min > 0 ? `Write between ${min} and ${max} characters.` : `Keep this under ${max} characters.` })(target, key);
};

export const ToDate = () => Transform(({ value }) => (value === undefined || value === null || value === '' ? undefined : new Date(value)));

export class AdminListQuery extends PaginationDto {
  @IsOptional() @TrimString() @IsString() @MaxLength(120) q?: string;
  @IsOptional() @IsString() @MaxLength(40) status?: string;
}

export class AuditQuery extends PaginationDto {
  @IsOptional() @IsUUID() actorId?: string;
  @IsOptional() @IsString() @MaxLength(60) entityType?: string;
  @IsOptional() @IsString() @MaxLength(80) entityId?: string;
  @IsOptional() @IsString() @MaxLength(80) action?: string;
  @IsOptional() @ToDate() @IsDate() from?: Date;
  @IsOptional() @ToDate() @IsDate() to?: Date;
}

export class ReasonDto {
  @Note(5, 1000) reason: string;
}

export class OptionalNoteDto {
  @IsOptional() @Note(0, 2000) note?: string;
}

export class RequiredNoteDto {
  @Note(3, 2000) note: string;
}

export class IdDto {
  @IsUUID() id: string;
}

export const InList = (values: readonly string[]) => IsIn(values as string[], { message: `Choose one of: ${values.join(', ')}.` });
export { IsInt };
