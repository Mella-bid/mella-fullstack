import { Type } from 'class-transformer';
import {
  ArrayMaxSize, IsArray, IsBoolean, IsDate, IsEnum, IsOptional, IsString, IsUUID, Length, Matches, MaxLength, ValidateNested,
} from 'class-validator';
import { DepartmentPosition, PermissionEffect, UserStatus } from '@prisma/client';
import { IsEmailAddress, IsPhoneNumber, IsStrongPassword, NormalizeEmail, NormalizePhone, TrimString } from '../common/validators';
import { Note, ToDate } from '../common/admin-dto';

export class ReauthDto {
  @IsString() @Length(1, 128) password: string;
}

class DepartmentAssignment {
  @IsUUID() departmentId: string;
  @IsEnum(DepartmentPosition) position: DepartmentPosition;
}

export class CreateStaffDto {
  @TrimString() @IsString() @Length(2, 80) @Matches(/^[^<>{}\\[\]\x00-\x1f]+$/, { message: 'The name contains characters that are not allowed.' })
  fullName: string;
  @NormalizeEmail() @IsEmailAddress() email: string;
  @NormalizePhone() @IsPhoneNumber() phone: string;
  /** Temporary password; the staff member must change it at first sign-in. */
  @IsStrongPassword() temporaryPassword: string;
  @IsUUID() roleId: string;
  @IsOptional() @IsArray() @ArrayMaxSize(10) @ValidateNested({ each: true }) @Type(() => DepartmentAssignment)
  departments?: DepartmentAssignment[];
  /** Individual permissions on top of the role and departments. */
  @IsOptional() @IsArray() @ArrayMaxSize(60) @IsString({ each: true }) permissions?: string[];
}

/** Replaces a staff member's department memberships; their individual grants are untouched. */
export class StaffDepartmentsDto {
  @IsArray() @ArrayMaxSize(10) @ValidateNested({ each: true }) @Type(() => DepartmentAssignment)
  departments: DepartmentAssignment[];
}

export class StaffStatusDto {
  @IsEnum(UserStatus) status: UserStatus;
  @Note(5, 500) reason: string;
}

export class StaffPasswordDto {
  /** Temporary password; they must choose their own at the next sign-in. */
  @IsStrongPassword() temporaryPassword: string;
  @Note(5, 500) reason: string;
}

export class AssignRoleDto {
  @IsUUID() roleId: string;
}

export class GrantPermissionDto {
  @IsString() @MaxLength(60) permission: string;
  /** ALLOW adds the permission; DENY takes it away even when a role or department gives it. */
  @IsOptional() @IsEnum(PermissionEffect) effect?: PermissionEffect;
  @Note(5, 500) reason: string;
  @IsOptional() @ToDate() @IsDate() expiresAt?: Date;
}

export class CreateRoleDto {
  @TrimString() @Matches(/^[A-Z][A-Z0-9_]{2,39}$/, { message: 'Use 3–40 capital letters, digits and underscores, e.g. PAYMENT_REVIEWER.' })
  name: string;
  @Note(5, 300) description: string;
  @IsEnum({ ADMIN: 'ADMIN', STAFF: 'STAFF' }, { message: 'Custom roles are ADMIN or STAFF level.' }) level: 'ADMIN' | 'STAFF';
  @IsArray() @ArrayMaxSize(60) @IsString({ each: true }) permissions: string[];
}

export class UpdateRoleDto {
  @IsOptional() @Note(5, 300) description?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(60) @IsString({ each: true }) permissions?: string[];
}

export class CreateDepartmentDto {
  @TrimString() @Matches(/^[A-Z][A-Z0-9_]{2,29}$/, { message: 'Use 3–30 capital letters, digits and underscores.' }) key: string;
  @TrimString() @IsString() @Length(3, 80) name: string;
  @Note(5, 400) description: string;
}

export class UpdateDepartmentDto {
  @IsOptional() @TrimString() @IsString() @Length(3, 80) name?: string;
  @IsOptional() @Note(5, 400) description?: string;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

export class DepartmentPermissionsDto {
  @IsArray() @ArrayMaxSize(60) @IsString({ each: true }) permissions: string[];
}

export class AddMemberDto {
  @IsUUID() userId: string;
  @IsEnum(DepartmentPosition) position: DepartmentPosition;
}

export class UpdateMemberDto {
  @IsEnum(DepartmentPosition) position: DepartmentPosition;
}
