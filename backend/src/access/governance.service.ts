import { Injectable } from '@nestjs/common';
import { Prisma, RoleLevel } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { SessionsService } from '../sessions/sessions.service';
import { hashPassword } from '../auth/auth.service';
import { Actor } from '../common/decorators';
import { assertNotSelf, conflict, forbid, invalid, notFound, page } from '../common/errors';
import { AccessService } from './access.service';
import { has, isHeadOf } from './access.types';
import { CUSTOM_DEPARTMENT_DOMAINS, DEPARTMENTS, Domain, LEVEL_RANK, PERMISSION_BY_KEY, PERMISSIONS, SYSTEM_ONLY } from './catalog';
import {
  AddMemberDto, CreateDepartmentDto, CreateRoleDto, CreateStaffDto, DepartmentPermissionsDto, GrantPermissionDto,
  StaffStatusDto, UpdateDepartmentDto, UpdateMemberDto, UpdateRoleDto,
} from './dto';

const STAFF_SELECT = {
  id: true, fullName: true, email: true, phone: true, status: true, mustChangePassword: true, lastLoginAt: true, createdAt: true,
  roles: { select: { assignedAt: true, role: { select: { id: true, name: true, level: true, isSystem: true } } } },
  departmentMemberships: { select: { position: true, department: { select: { id: true, key: true, name: true } } } },
} satisfies Prisma.UserSelect;

const staffWhere: Prisma.UserWhereInput = { deletedAt: null, roles: { some: { role: { level: { not: 'CUSTOMER' } } } } };

/**
 * Staff, roles, departments and permission grants. Every change:
 *  - is refused when aimed at the actor themself,
 *  - re-checks separation-of-duties conflicts for everyone it affects (inside the transaction),
 *  - writes an audit entry in the same transaction.
 */
@Injectable()
export class GovernanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly audit: AuditService,
    private readonly sessions: SessionsService,
  ) {}

  // ---------------------------------------------------------------- catalogue

  catalog() {
    return {
      permissions: PERMISSIONS.map((p) => ({ ...p, sensitive: !!p.sensitive, systemOnly: SYSTEM_ONLY.has(p.key) })),
      departments: DEPARTMENTS.map((d) => ({ key: d.key, domains: d.domains })),
    };
  }

  private assertGrantable(keys: string[]) {
    for (const k of keys) {
      if (!PERMISSION_BY_KEY.has(k)) throw invalid(`Unknown permission “${k}”.`, 'UNKNOWN_PERMISSION');
      if (SYSTEM_ONLY.has(k)) throw forbid(`“${k}” belongs to the super admin role only and cannot be granted.`, 'SYSTEM_PERMISSION');
    }
  }

  private async permissionIds(keys: string[], db: Prisma.TransactionClient) {
    const rows = await db.permission.findMany({ where: { key: { in: keys } }, select: { id: true, key: true } });
    return rows;
  }

  // ---------------------------------------------------------------- staff

  async listStaff(q: { page: number; limit: number; q?: string; status?: string }) {
    const where: Prisma.UserWhereInput = {
      ...staffWhere,
      ...(q.status ? { status: q.status as any } : {}),
      ...(q.q ? { OR: [{ fullName: { contains: q.q, mode: 'insensitive' } }, { email: { contains: q.q, mode: 'insensitive' } }, { phone: { contains: q.q } }] } : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({ where, select: STAFF_SELECT, orderBy: { fullName: 'asc' }, skip: (q.page - 1) * q.limit, take: q.limit }),
      this.prisma.user.count({ where }),
    ]);
    return page(items, total, q.page, q.limit);
  }

  async getStaff(id: string) {
    const user = await this.prisma.user.findFirst({
      where: { id, ...staffWhere },
      select: {
        ...STAFF_SELECT,
        directPermissions: { select: { id: true, reason: true, expiresAt: true, createdAt: true, permission: { select: { key: true } }, grantedBy: { select: { id: true, fullName: true } } } },
      },
    });
    if (!user) throw notFound('Staff member');
    const profile = await this.access.profile(id);
    // Explain where each effective permission comes from.
    const roles = await this.prisma.role.findMany({ where: { users: { some: { userId: id } } }, select: { name: true, permissions: { select: { permission: { select: { key: true } } } } } });
    const depts = await this.prisma.department.findMany({ where: { isActive: true, members: { some: { userId: id } } }, select: { name: true, permissions: { select: { permission: { select: { key: true } } } } } });
    const sources: Record<string, string[]> = {};
    const add = (k: string, s: string) => { (sources[k] ??= []).push(s); };
    roles.forEach((r) => r.permissions.forEach((p) => add(p.permission.key, `Role: ${r.name}`)));
    depts.forEach((d) => d.permissions.forEach((p) => add(p.permission.key, `Department: ${d.name}`)));
    user.directPermissions.filter((d) => !d.expiresAt || d.expiresAt > new Date()).forEach((d) => add(d.permission.key, 'Direct grant'));
    return { user, level: profile.level, effectivePermissions: [...profile.permissions].sort().map((key) => ({ key, sources: sources[key] ?? [] })) };
  }

  /** People who could be assigned work (used by assignment pickers). */
  async assignableStaff(permission?: string, departmentId?: string) {
    const users = await this.prisma.user.findMany({
      where: { ...staffWhere, status: 'ACTIVE', ...(departmentId ? { departmentMemberships: { some: { departmentId } } } : {}) },
      select: { id: true, fullName: true, email: true }, orderBy: { fullName: 'asc' }, take: 200,
    });
    if (!permission) return users;
    const out = [];
    for (const u of users) if ((await this.access.profile(u.id)).permissions.has(permission)) out.push(u);
    return out;
  }

  async createStaff(actor: Actor, dto: CreateStaffDto) {
    const role = await this.prisma.role.findUnique({ where: { id: dto.roleId } });
    if (!role || role.level === 'CUSTOMER') throw invalid('Choose a staff, admin or super admin role.', 'INVALID_ROLE');
    if ((role.level === 'SUPER_ADMIN' || role.level === 'ADMIN') && !has(actor, 'roles.manage')) {
      throw forbid('Only someone who can manage roles may create administrators.');
    }
    const clash = await this.prisma.user.findFirst({ where: { OR: [{ email: dto.email }, { phone: dto.phone }] }, select: { email: true } });
    if (clash) {
      const field = clash.email === dto.email ? 'email' : 'phone';
      throw conflict('An account with these details already exists.', 'DUPLICATE_ACCOUNT', { [field]: [`An account with this ${field} already exists.`] });
    }
    const passwordHash = await hashPassword(dto.temporaryPassword);
    return this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          fullName: dto.fullName, email: dto.email, phone: dto.phone, passwordHash, mustChangePassword: true, termsAcceptedAt: new Date(),
          profile: { create: {} },
          roles: { create: { roleId: role.id } },
          departmentMemberships: { create: (dto.departments ?? []).map((d) => ({ departmentId: d.departmentId, position: d.position, addedById: actor.id })) },
        },
        select: STAFF_SELECT,
      });
      await this.access.assertNoConflicts([user.id], tx);
      await this.audit.record(actor, { action: 'staff.created', entityType: 'User', entityId: user.id, after: { fullName: user.fullName, email: user.email, role: role.name, departments: dto.departments ?? [] } }, tx);
      await tx.notification.create({ data: { userId: user.id, type: 'ACCOUNT', title: 'Welcome to the Mella team', body: 'Your staff account is ready. Set a new password the first time you sign in.' } });
      return user;
    });
  }

  private async assertNotLastSuperAdmin(userId: string, db: Prisma.TransactionClient) {
    const isSuper = await db.userRole.count({ where: { userId, role: { level: 'SUPER_ADMIN' } } });
    if (!isSuper) return;
    const others = await db.user.count({ where: { id: { not: userId }, status: 'ACTIVE', deletedAt: null, roles: { some: { role: { level: 'SUPER_ADMIN' } } } } });
    if (others === 0) throw forbid('This is the only active super admin. Appoint another one first.', 'LAST_SUPER_ADMIN');
  }

  async setStaffStatus(actor: Actor, id: string, dto: StaffStatusDto) {
    assertNotSelf(actor.id, id, 'your own account status');
    const target = await this.prisma.user.findFirst({ where: { id, ...staffWhere }, select: { id: true, status: true } });
    if (!target) throw notFound('Staff member');
    const targetProfile = await this.access.profile(id);
    if (LEVEL_RANK[targetProfile.level] >= LEVEL_RANK[actor.level] && actor.level !== 'SUPER_ADMIN') {
      throw forbid('You can only change the status of staff below your own level.');
    }
    return this.prisma.$transaction(async (tx) => {
      if (dto.status !== 'ACTIVE') await this.assertNotLastSuperAdmin(id, tx);
      const user = await tx.user.update({ where: { id }, data: { status: dto.status }, select: STAFF_SELECT });
      if (dto.status !== 'ACTIVE') {
        await tx.session.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date(), revokedReason: 'account_status_changed' } });
      }
      await this.audit.record(actor, { action: 'staff.status_changed', entityType: 'User', entityId: id, before: { status: target.status }, after: { status: dto.status }, metadata: { reason: dto.reason } }, tx);
      return user;
    });
  }

  async assignRole(actor: Actor, userId: string, roleId: string) {
    assertNotSelf(actor.id, userId);
    const [target, role] = await Promise.all([
      this.prisma.user.findFirst({ where: { id: userId, ...staffWhere }, select: { id: true, roles: { select: { roleId: true } } } }),
      this.prisma.role.findUnique({ where: { id: roleId } }),
    ]);
    if (!target) throw notFound('Staff member');
    if (!role || role.level === 'CUSTOMER') throw invalid('Customer accounts cannot be turned into staff. Create a separate staff account.', 'INVALID_ROLE');
    if (target.roles.some((r) => r.roleId === roleId)) throw conflict('That role is already assigned.');
    return this.prisma.$transaction(async (tx) => {
      await tx.userRole.create({ data: { userId, roleId } });
      await this.access.assertNoConflicts([userId], tx);
      await this.audit.record(actor, { action: 'staff.role_assigned', entityType: 'User', entityId: userId, after: { role: role.name, level: role.level } }, tx);
      await tx.notification.create({ data: { userId, type: 'SECURITY', title: 'Your access changed', body: `You were given the ${role.name} role.` } });
      return { ok: true };
    });
  }

  async removeRole(actor: Actor, userId: string, roleId: string) {
    assertNotSelf(actor.id, userId);
    const link = await this.prisma.userRole.findUnique({ where: { userId_roleId: { userId, roleId } }, include: { role: true } });
    if (!link) throw notFound('Role assignment');
    return this.prisma.$transaction(async (tx) => {
      if (link.role.level === 'SUPER_ADMIN') await this.assertNotLastSuperAdmin(userId, tx);
      const remaining = await tx.userRole.count({ where: { userId, roleId: { not: roleId }, role: { level: { not: 'CUSTOMER' } } } });
      if (remaining === 0) throw invalid('Staff need at least one staff role. Suspend the account instead.', 'LAST_ROLE');
      await tx.userRole.delete({ where: { userId_roleId: { userId, roleId } } });
      await this.audit.record(actor, { action: 'staff.role_removed', entityType: 'User', entityId: userId, before: { role: link.role.name } }, tx);
      return { ok: true };
    });
  }

  async grantPermission(actor: Actor, userId: string, dto: GrantPermissionDto) {
    assertNotSelf(actor.id, userId);
    this.assertGrantable([dto.permission]);
    if (dto.expiresAt && dto.expiresAt <= new Date()) throw invalid('Choose an expiry date in the future.', 'VALIDATION_FAILED', { expiresAt: ['Choose a date in the future.'] });
    const target = await this.prisma.user.findFirst({ where: { id: userId, ...staffWhere }, select: { id: true } });
    if (!target) throw notFound('Staff member');
    return this.prisma.$transaction(async (tx) => {
      const [perm] = await this.permissionIds([dto.permission], tx);
      const grant = await tx.userPermission.upsert({
        where: { userId_permissionId: { userId, permissionId: perm.id } },
        update: { reason: dto.reason, expiresAt: dto.expiresAt ?? null, grantedById: actor.id },
        create: { userId, permissionId: perm.id, reason: dto.reason, expiresAt: dto.expiresAt ?? null, grantedById: actor.id },
      });
      await this.access.assertNoConflicts([userId], tx);
      await this.audit.record(actor, { action: 'permission.granted', entityType: 'User', entityId: userId, after: { permission: dto.permission, expiresAt: dto.expiresAt ?? null }, metadata: { reason: dto.reason } }, tx);
      await tx.notification.create({ data: { userId, type: 'SECURITY', title: 'Your access changed', body: `You were granted: ${PERMISSION_BY_KEY.get(dto.permission)?.description}.` } });
      return grant;
    });
  }

  async revokePermission(actor: Actor, userId: string, key: string) {
    assertNotSelf(actor.id, userId);
    const grant = await this.prisma.userPermission.findFirst({ where: { userId, permission: { key } } });
    if (!grant) throw notFound('Permission grant');
    return this.prisma.$transaction(async (tx) => {
      await tx.userPermission.delete({ where: { id: grant.id } });
      await this.audit.record(actor, { action: 'permission.revoked', entityType: 'User', entityId: userId, before: { permission: key } }, tx);
      return { ok: true };
    });
  }

  // ---------------------------------------------------------------- roles

  async listRoles() {
    const roles = await this.prisma.role.findMany({
      orderBy: [{ isSystem: 'desc' }, { name: 'asc' }],
      select: { id: true, name: true, description: true, level: true, isSystem: true, createdAt: true, permissions: { select: { permission: { select: { key: true } } } }, _count: { select: { users: true } } },
    });
    return roles.map(({ permissions, _count, ...r }) => ({ ...r, permissions: permissions.map((p) => p.permission.key).sort(), userCount: _count.users }));
  }

  async createRole(actor: Actor, dto: CreateRoleDto) {
    this.assertGrantable(dto.permissions);
    if (await this.prisma.role.findUnique({ where: { name: dto.name } })) throw conflict('A role with that name already exists.', 'DUPLICATE', { name: ['A role with that name already exists.'] });
    return this.prisma.$transaction(async (tx) => {
      const ids = await this.permissionIds([...new Set([...dto.permissions, 'admin.access'])], tx);
      const role = await tx.role.create({
        data: { name: dto.name, description: dto.description, level: dto.level as RoleLevel, isSystem: false, permissions: { create: ids.map((p) => ({ permissionId: p.id })) } },
      });
      await this.audit.record(actor, { action: 'role.created', entityType: 'Role', entityId: role.id, after: { name: role.name, level: role.level, permissions: ids.map((p) => p.key) } }, tx);
      return role;
    });
  }

  async updateRole(actor: Actor, id: string, dto: UpdateRoleDto) {
    const role = await this.prisma.role.findUnique({ where: { id }, include: { permissions: { include: { permission: true } }, users: { select: { userId: true } } } });
    if (!role) throw notFound('Role');
    if (role.isSystem) throw forbid('System roles are fixed. Create a custom role instead.', 'SYSTEM_ROLE');
    if (role.users.some((u) => u.userId === actor.id)) throw forbid('You cannot edit a role you hold yourself.', 'SELF_ACTION_FORBIDDEN');
    if (dto.permissions) this.assertGrantable(dto.permissions);
    return this.prisma.$transaction(async (tx) => {
      const before = { description: role.description, permissions: role.permissions.map((p) => p.permission.key).sort() };
      if (dto.description !== undefined) await tx.role.update({ where: { id }, data: { description: dto.description } });
      if (dto.permissions) {
        const ids = await this.permissionIds([...new Set([...dto.permissions, 'admin.access'])], tx);
        await tx.rolePermission.deleteMany({ where: { roleId: id } });
        await tx.rolePermission.createMany({ data: ids.map((p) => ({ roleId: id, permissionId: p.id })) });
        await this.access.assertNoConflicts(role.users.map((u) => u.userId), tx);
      }
      const after = await tx.role.findUniqueOrThrow({ where: { id }, include: { permissions: { include: { permission: true } } } });
      await this.audit.record(actor, { action: 'role.updated', entityType: 'Role', entityId: id, before, after: { description: after.description, permissions: after.permissions.map((p) => p.permission.key).sort() } }, tx);
      return { ok: true };
    });
  }

  async deleteRole(actor: Actor, id: string) {
    const role = await this.prisma.role.findUnique({ where: { id }, include: { _count: { select: { users: true } } } });
    if (!role) throw notFound('Role');
    if (role.isSystem) throw forbid('System roles cannot be deleted.', 'SYSTEM_ROLE');
    if (role._count.users > 0) throw invalid('Remove this role from everyone who holds it first.', 'ROLE_IN_USE');
    return this.prisma.$transaction(async (tx) => {
      await tx.role.delete({ where: { id } });
      await this.audit.record(actor, { action: 'role.deleted', entityType: 'Role', entityId: id, before: { name: role.name } }, tx);
      return { ok: true };
    });
  }

  // ---------------------------------------------------------------- departments

  private allowedDomains(key: string): Domain[] {
    return DEPARTMENTS.find((d) => d.key === key)?.domains ?? CUSTOM_DEPARTMENT_DOMAINS;
  }

  async listDepartments() {
    const rows = await this.prisma.department.findMany({
      orderBy: [{ isSystem: 'desc' }, { name: 'asc' }],
      include: {
        permissions: { select: { permission: { select: { key: true } } } },
        members: { select: { position: true, user: { select: { id: true, fullName: true } } } },
        _count: { select: { tasks: { where: { status: { in: ['OPEN', 'IN_PROGRESS', 'BLOCKED'] } } } } },
      },
    });
    return rows.map(({ permissions, members, _count, ...d }) => ({
      ...d,
      permissions: permissions.map((p) => p.permission.key).sort(),
      memberCount: members.length,
      heads: members.filter((m) => m.position === 'HEAD').map((m) => m.user),
      openTasks: _count.tasks,
    }));
  }

  async getDepartment(id: string) {
    const d = await this.prisma.department.findUnique({
      where: { id },
      include: {
        permissions: { select: { permission: { select: { key: true } } } },
        members: { orderBy: [{ position: 'asc' }, { createdAt: 'asc' }], select: { id: true, position: true, createdAt: true, user: { select: { id: true, fullName: true, email: true, status: true } } } },
      },
    });
    if (!d) throw notFound('Department');
    const domains = this.allowedDomains(d.key);
    return {
      ...d,
      permissions: d.permissions.map((p) => p.permission.key).sort(),
      allowedPermissions: PERMISSIONS.filter((p) => domains.includes(p.domain) && !SYSTEM_ONLY.has(p.key)).map((p) => p.key),
    };
  }

  async createDepartment(actor: Actor, dto: CreateDepartmentDto) {
    const clash = await this.prisma.department.findFirst({ where: { OR: [{ key: dto.key }, { name: dto.name }] } });
    if (clash) throw conflict('A department with that key or name already exists.');
    return this.prisma.$transaction(async (tx) => {
      const d = await tx.department.create({ data: { key: dto.key, name: dto.name, description: dto.description, isSystem: false } });
      await this.audit.record(actor, { action: 'department.created', entityType: 'Department', entityId: d.id, departmentKey: d.key, after: dto }, tx);
      return d;
    });
  }

  async updateDepartment(actor: Actor, id: string, dto: UpdateDepartmentDto) {
    const d = await this.prisma.department.findUnique({ where: { id } });
    if (!d) throw notFound('Department');
    if (d.isSystem && dto.isActive === false) throw forbid('Core departments cannot be deactivated.', 'SYSTEM_DEPARTMENT');
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.department.update({ where: { id }, data: dto });
      await this.audit.record(actor, { action: 'department.updated', entityType: 'Department', entityId: id, departmentKey: d.key, before: { name: d.name, description: d.description, isActive: d.isActive }, after: dto }, tx);
      return updated;
    });
  }

  async setDepartmentPermissions(actor: Actor, id: string, dto: DepartmentPermissionsDto) {
    const d = await this.prisma.department.findUnique({ where: { id }, include: { members: { select: { userId: true } }, permissions: { include: { permission: true } } } });
    if (!d) throw notFound('Department');
    if (d.members.some((m) => m.userId === actor.id)) throw forbid('You cannot change the permissions of a department you belong to.', 'SELF_ACTION_FORBIDDEN');
    this.assertGrantable(dto.permissions);
    const domains = this.allowedDomains(d.key);
    const outside = dto.permissions.filter((k) => !domains.includes(PERMISSION_BY_KEY.get(k)!.domain));
    if (outside.length) throw forbid(`${d.name} cannot hold permissions outside its area: ${outside.join(', ')}.`, 'DEPARTMENT_SCOPE');
    return this.prisma.$transaction(async (tx) => {
      const ids = await this.permissionIds([...new Set(dto.permissions)], tx);
      await tx.departmentPermission.deleteMany({ where: { departmentId: id } });
      await tx.departmentPermission.createMany({ data: ids.map((p) => ({ departmentId: id, permissionId: p.id, grantedById: actor.id })) });
      await this.access.assertNoConflicts(d.members.map((m) => m.userId), tx);
      await this.audit.record(actor, {
        action: 'department.permissions_set', entityType: 'Department', entityId: id, departmentKey: d.key,
        before: d.permissions.map((p) => p.permission.key).sort(), after: [...new Set(dto.permissions)].sort(),
      }, tx);
      return { ok: true };
    });
  }

  /** Super admins (departments.manage) manage any membership; department heads may add/remove ordinary staff members. */
  private async assertCanManageMembers(actor: Actor, departmentKey: string, position: 'HEAD' | 'MEMBER') {
    if (has(actor, 'departments.manage')) return;
    if (isHeadOf(actor, departmentKey) && position === 'MEMBER') return;
    throw forbid('Only a super admin, or the head of this department for ordinary members, can change its membership.');
  }

  async addMember(actor: Actor, departmentId: string, dto: AddMemberDto) {
    assertNotSelf(actor.id, dto.userId, 'your own department membership');
    const d = await this.prisma.department.findUnique({ where: { id: departmentId } });
    if (!d || !d.isActive) throw notFound('Department');
    await this.assertCanManageMembers(actor, d.key, dto.position);
    const target = await this.access.profile(dto.userId);
    if (target.level === 'CUSTOMER') throw invalid('Only staff accounts can join departments.', 'NOT_STAFF');
    if (!has(actor, 'departments.manage') && target.level !== 'STAFF') throw forbid('Department heads can only add staff-level members.');
    if (target.level === 'SUPER_ADMIN') throw forbid('Super admins oversee departments rather than working in them.', 'SUPER_ADMIN_OVERSIGHT');
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.departmentMember.findUnique({ where: { departmentId_userId: { departmentId, userId: dto.userId } } });
      if (existing) throw conflict('That person is already in this department.');
      const m = await tx.departmentMember.create({ data: { departmentId, userId: dto.userId, position: dto.position, addedById: actor.id } });
      await this.access.assertNoConflicts([dto.userId], tx);
      await this.audit.record(actor, { action: 'department.member_added', entityType: 'Department', entityId: departmentId, departmentKey: d.key, after: { userId: dto.userId, position: dto.position } }, tx);
      await tx.notification.create({ data: { userId: dto.userId, type: 'ACCOUNT', title: `You joined ${d.name}`, body: `You were added to ${d.name} as ${dto.position === 'HEAD' ? 'department head' : 'a member'}.` } });
      return m;
    });
  }

  async updateMember(actor: Actor, departmentId: string, userId: string, dto: UpdateMemberDto) {
    assertNotSelf(actor.id, userId, 'your own department position');
    if (!has(actor, 'departments.manage')) throw forbid('Only a super admin can change department positions.');
    const m = await this.prisma.departmentMember.findUnique({ where: { departmentId_userId: { departmentId, userId } }, include: { department: true } });
    if (!m) throw notFound('Department member');
    return this.prisma.$transaction(async (tx) => {
      await tx.departmentMember.update({ where: { id: m.id }, data: { position: dto.position } });
      await this.audit.record(actor, { action: 'department.member_position_changed', entityType: 'Department', entityId: departmentId, departmentKey: m.department.key, before: { userId, position: m.position }, after: { userId, position: dto.position } }, tx);
      return { ok: true };
    });
  }

  async removeMember(actor: Actor, departmentId: string, userId: string) {
    assertNotSelf(actor.id, userId, 'your own department membership');
    const m = await this.prisma.departmentMember.findUnique({ where: { departmentId_userId: { departmentId, userId } }, include: { department: true } });
    if (!m) throw notFound('Department member');
    await this.assertCanManageMembers(actor, m.department.key, m.position);
    return this.prisma.$transaction(async (tx) => {
      await tx.departmentMember.delete({ where: { id: m.id } });
      await this.audit.record(actor, { action: 'department.member_removed', entityType: 'Department', entityId: departmentId, departmentKey: m.department.key, before: { userId, position: m.position } }, tx);
      return { ok: true };
    });
  }

  // ---------------------------------------------------------------- self

  async me(actor: Actor) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: actor.id }, select: { id: true, fullName: true, email: true, mustChangePassword: true } });
    const session = await this.prisma.session.findUnique({ where: { id: actor.sessionId }, select: { reauthAt: true, expiresAt: true } });
    return {
      user,
      level: actor.level,
      roles: actor.roles,
      permissions: [...actor.permissions].sort(),
      departments: actor.departments,
      reauthAt: session?.reauthAt ?? null,
      sessionExpiresAt: session?.expiresAt ?? null,
    };
  }

  async reauthenticated(actor: Actor) {
    await this.sessions.markReauthenticated(actor.sessionId);
    await this.audit.record(actor, { action: 'auth.reauthenticated', entityType: 'Session', entityId: actor.sessionId });
    return { ok: true, reauthAt: new Date() };
  }
}
