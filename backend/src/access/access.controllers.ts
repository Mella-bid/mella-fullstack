import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query, UnauthorizedException } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import * as argon2 from 'argon2';
import { IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { PrismaService } from '../database/prisma.service';
import { Actor, AllowPendingPasswordChange, CurrentActor, RecentAuth, RequirePermissions, StaffOnly } from '../common/decorators';
import { AdminListQuery, AuditQuery } from '../common/admin-dto';
import { AuditService } from '../audit/audit.service';
import { GovernanceService } from './governance.service';
import {
  AddMemberDto, AssignRoleDto, CreateDepartmentDto, CreateRoleDto, CreateStaffDto, DepartmentPermissionsDto, GrantPermissionDto,
  ReauthDto, StaffDepartmentsDto, StaffPasswordDto, StaffStatusDto, UpdateDepartmentDto, UpdateMemberDto, UpdateRoleDto,
} from './dto';

class AssignableQuery {
  @IsOptional() @IsString() @MaxLength(60) permission?: string;
  @IsOptional() @IsUUID() departmentId?: string;
}

@StaffOnly()
@Controller({ path: 'admin', version: '1' })
export class AdminSelfController {
  constructor(private readonly gov: GovernanceService, private readonly prisma: PrismaService) {}

  @AllowPendingPasswordChange()
  @Get('me')
  me(@CurrentActor() actor: Actor) {
    return this.gov.me(actor);
  }

  /** Step-up authentication: re-entering the password unlocks sensitive actions for a few minutes. */
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @HttpCode(200)
  @Post('reauth')
  async reauth(@CurrentActor() actor: Actor, @Body() dto: ReauthDto) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: actor.id }, select: { passwordHash: true } });
    const ok = await argon2.verify(user.passwordHash, dto.password).catch(() => false);
    if (!ok) {
      throw new UnauthorizedException({ message: 'That password is not correct.', code: 'INVALID_CURRENT_PASSWORD', fieldErrors: { password: ['That password is not correct.'] } });
    }
    return this.gov.reauthenticated(actor);
  }

  @Get('permissions')
  catalog(@CurrentActor() actor: Actor) {
    return this.gov.catalog(actor);
  }
}

@StaffOnly()
@Controller({ path: 'admin/audit-log', version: '1' })
export class AuditController {
  constructor(private readonly audit: AuditService) {}

  @RequirePermissions('audit.read')
  @Get()
  list(@Query() q: AuditQuery) {
    return this.audit.list(q);
  }
}

@StaffOnly()
@Controller({ path: 'admin/staff', version: '1' })
export class StaffController {
  constructor(private readonly gov: GovernanceService) {}

  @RequirePermissions('staff.read')
  @Get()
  list(@Query() q: AdminListQuery) {
    return this.gov.listStaff(q);
  }

  /** Lightweight picker list for assigning work; any staff member may need it. */
  @Get('assignable')
  assignable(@Query() q: AssignableQuery) {
    return this.gov.assignableStaff(q.permission, q.departmentId);
  }

  @RequirePermissions('staff.read')
  @Get(':id')
  get(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.gov.getStaff(actor, id);
  }

  @RequirePermissions('staff.manage')
  @RecentAuth()
  @Post()
  create(@CurrentActor() actor: Actor, @Body() dto: CreateStaffDto) {
    return this.gov.createStaff(actor, dto);
  }

  @RequirePermissions('staff.manage')
  @RecentAuth()
  @Patch(':id/status')
  status(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: StaffStatusDto) {
    return this.gov.setStaffStatus(actor, id, dto);
  }

  @RequirePermissions('staff.manage')
  @RecentAuth()
  @HttpCode(200)
  @Post(':id/password')
  resetPassword(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: StaffPasswordDto) {
    return this.gov.resetStaffPassword(actor, id, dto);
  }

  @RequirePermissions('roles.manage')
  @RecentAuth()
  @Post(':id/roles')
  assignRole(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AssignRoleDto) {
    return this.gov.assignRole(actor, id, dto.roleId);
  }

  @RequirePermissions('roles.manage')
  @RecentAuth()
  @Delete(':id/roles/:roleId')
  removeRole(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Param('roleId', ParseUUIDPipe) roleId: string) {
    return this.gov.removeRole(actor, id, roleId);
  }

  @RequirePermissions('permissions.manage')
  @RecentAuth()
  @Post(':id/permissions')
  grant(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: GrantPermissionDto) {
    return this.gov.grantPermission(actor, id, dto);
  }

  @RequirePermissions('permissions.manage')
  @RecentAuth()
  @Delete(':id/permissions/:key')
  revoke(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Param('key') key: string) {
    return this.gov.revokePermission(actor, id, key);
  }

  /** Move a staff member between departments; individual grants are kept. */
  @RequirePermissions('departments.manage')
  @RecentAuth()
  @Put(':id/departments')
  setDepartments(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: StaffDepartmentsDto) {
    return this.gov.setStaffDepartments(actor, id, dto);
  }
}

@StaffOnly()
@Controller({ path: 'admin/roles', version: '1' })
export class RolesController {
  constructor(private readonly gov: GovernanceService) {}

  @RequirePermissions('staff.read')
  @Get()
  list() {
    return this.gov.listRoles();
  }

  @RequirePermissions('roles.manage')
  @RecentAuth()
  @Post()
  create(@CurrentActor() actor: Actor, @Body() dto: CreateRoleDto) {
    return this.gov.createRole(actor, dto);
  }

  @RequirePermissions('roles.manage')
  @RecentAuth()
  @Patch(':id')
  update(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateRoleDto) {
    return this.gov.updateRole(actor, id, dto);
  }

  @RequirePermissions('roles.manage')
  @RecentAuth()
  @Delete(':id')
  remove(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.gov.deleteRole(actor, id);
  }
}

@StaffOnly()
@Controller({ path: 'admin/departments', version: '1' })
export class DepartmentsController {
  constructor(private readonly gov: GovernanceService) {}

  @Get()
  list() {
    return this.gov.listDepartments();
  }

  @Get(':id')
  get(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.gov.getDepartment(actor, id);
  }

  @RequirePermissions('departments.manage')
  @RecentAuth()
  @Post()
  create(@CurrentActor() actor: Actor, @Body() dto: CreateDepartmentDto) {
    return this.gov.createDepartment(actor, dto);
  }

  @RequirePermissions('departments.manage')
  @Patch(':id')
  update(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateDepartmentDto) {
    return this.gov.updateDepartment(actor, id, dto);
  }

  @RequirePermissions('departments.manage')
  @RecentAuth()
  @Delete(':id')
  remove(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.gov.deleteDepartment(actor, id);
  }

  @RequirePermissions('permissions.manage')
  @RecentAuth()
  @Put(':id/permissions')
  setPermissions(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: DepartmentPermissionsDto) {
    return this.gov.setDepartmentPermissions(actor, id, dto);
  }

  @RequirePermissions('departments.manage')
  @RecentAuth()
  @Post(':id/members')
  addMember(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AddMemberDto) {
    return this.gov.addMember(actor, id, dto);
  }

  @RequirePermissions('departments.manage')
  @RecentAuth()
  @Patch(':id/members/:userId')
  updateMember(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Param('userId', ParseUUIDPipe) userId: string, @Body() dto: UpdateMemberDto) {
    return this.gov.updateMember(actor, id, userId, dto);
  }

  @RequirePermissions('departments.manage')
  @RecentAuth()
  @Delete(':id/members/:userId')
  removeMember(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Param('userId', ParseUUIDPipe) userId: string) {
    return this.gov.removeMember(actor, id, userId);
  }
}
