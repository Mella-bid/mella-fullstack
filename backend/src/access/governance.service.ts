import { Injectable } from '@nestjs/common';
import { clearAllLoginLocks } from '../auth/login-throttle';
import { Prisma, RoleLevel, UserStatus } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { SessionsService } from '../sessions/sessions.service';
import { hashPassword } from '../auth/auth.service';
import { Actor } from '../common/decorators';
import { assertNotSelf, conflict, forbid, invalid, notFound, page, statusFilter } from '../common/errors';
import { AccessService } from './access.service';
import { has } from './access.types';
import { canDelegate, MONEY_HANDLING, outranks, PERMISSION_BY_KEY, PERMISSIONS, REQUIRES, SUPER_ADMIN_DELEGATION, SYSTEM_ONLY, withDependents, withRequirements } from './catalog';
import {
  AddMemberDto, CreateDepartmentDto, CreateRoleDto, CreateStaffDto, DepartmentPermissionsDto, GrantPermissionDto,
  StaffDepartmentsDto, StaffPasswordDto, StaffStatusDto, UpdateDepartmentDto, UpdateMemberDto, UpdateRoleDto,
} from './dto';

const STAFF_SELECT = {
  id: true, fullName: true, email: true, phone: true, status: true, mustChangePassword: true, lastLoginAt: true, createdAt: true,
  roles: { select: { assignedAt: true, role: { select: { id: true, name: true, level: true, isSystem: true } } } },
  departmentMemberships: { select: { position: true, department: { select: { id: true, key: true, name: true } } } },
} satisfies Prisma.UserSelect;

const staffWhere: Prisma.UserWhereInput = { deletedAt: null, roles: { some: { role: { level: { not: 'CUSTOMER' } } } } };

type Tx = Prisma.TransactionClient;

/**
 * Staff, roles, departments and permission grants. Every change:
 *  - is refused when aimed at the actor themself,
 *  - may only touch accounts below the actor's tier (see `outranks`),
 *  - may only hand out or take away permissions within the actor's delegation ceiling (see `canDelegate`),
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

  // ---------------------------------------------------------------- catalogue & authority checks

  catalog(actor: Actor) {
    return {
      permissions: PERMISSIONS.map((p) => ({
        ...p,
        sensitive: !!p.sensitive,
        systemOnly: SYSTEM_ONLY.has(p.key),
        superAdminDelegation: SUPER_ADMIN_DELEGATION.has(p.key),
        moneyHandling: MONEY_HANDLING.has(p.key),
        delegable: canDelegate(actor.level, p.key),
        requires: REQUIRES[p.key] ?? [],
      })),
    };
  }

  /** Every key must exist and be within what the actor may hand out or take away. */
  private assertDelegable(actor: Actor, keys: Iterable<string>) {
    for (const k of keys) {
      if (!PERMISSION_BY_KEY.has(k)) throw invalid(`Unknown permission “${k}”.`, 'UNKNOWN_PERMISSION');
      if (SYSTEM_ONLY.has(k) || k === 'admin.access') throw forbid(`“${k}” belongs to the super admin role only and cannot be granted.`, 'SYSTEM_PERMISSION');
      if (!canDelegate(actor.level, k)) throw forbid(`“${k}” is beyond your authority. Only a super admin can grant or remove it.`, 'BEYOND_AUTHORITY');
    }
  }

  /** The actor must outrank the account they are changing. */
  private async assertOutranks(actor: Actor, userId: string, db: Tx | PrismaService = this.prisma) {
    const target = await this.access.profile(userId, db);
    if (target.level === 'CUSTOMER') throw notFound('Staff member');
    if (!outranks(actor.level, target.level)) throw forbid('You can only change the access of staff below your own tier.', 'TARGET_OUTRANKS_YOU');
    return target;
  }

  /** Changing a department's permissions changes every member's access: the actor must outrank them all. */
  private async assertOutranksMembers(actor: Actor, departmentId: string, db: Tx | PrismaService = this.prisma) {
    const members = await db.departmentMember.findMany({ where: { departmentId }, select: { userId: true } });
    if (members.some((m) => m.userId === actor.id)) throw forbid('You cannot change a department you belong to.', 'SELF_ACTION_FORBIDDEN');
    for (const m of members) {
      const p = await this.access.profile(m.userId, db);
      if (p.level !== 'CUSTOMER' && !outranks(actor.level, p.level)) {
        throw forbid('This department has members at or above your tier, so only someone senior to them can change it.', 'TARGET_OUTRANKS_YOU');
      }
    }
    return members.map((m) => m.userId);
  }

  private async departmentPermissionKeys(departmentId: string, db: Tx | PrismaService = this.prisma) {
    const rows = await db.departmentPermission.findMany({ where: { departmentId }, select: { permission: { select: { key: true } } } });
    return rows.map((r) => r.permission.key);
  }

  private async permissionIds(keys: string[], db: Tx) {
    return db.permission.findMany({ where: { key: { in: keys } }, select: { id: true, key: true } });
  }

  // ---------------------------------------------------------------- staff

  async listStaff(q: { page: number; limit: number; q?: string; status?: string }) {
    const where: Prisma.UserWhereInput = {
      ...staffWhere,
      ...(q.status ? { status: statusFilter(q.status, UserStatus) } : {}),
      ...(q.q ? { OR: [{ fullName: { contains: q.q, mode: 'insensitive' } }, { email: { contains: q.q, mode: 'insensitive' } }, { phone: { contains: q.q } }] } : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({ where, select: STAFF_SELECT, orderBy: { fullName: 'asc' }, skip: (q.page - 1) * q.limit, take: q.limit }),
      this.prisma.user.count({ where }),
    ]);
    return page(items, total, q.page, q.limit);
  }

  async getStaff(actor: Actor, id: string) {
    const user = await this.prisma.user.findFirst({
      where: { id, ...staffWhere },
      select: {
        ...STAFF_SELECT,
        directPermissions: { orderBy: { createdAt: 'asc' }, select: { id: true, effect: true, reason: true, expiresAt: true, createdAt: true, permission: { select: { key: true } }, grantedBy: { select: { id: true, fullName: true } } } },
      },
    });
    if (!user) throw notFound('Staff member');
    const profile = await this.access.profile(id);
    // Explain where each effective (and each denied) permission comes from.
    const roles = await this.prisma.role.findMany({ where: { users: { some: { userId: id } } }, select: { name: true, permissions: { select: { permission: { select: { key: true } } } } } });
    const depts = await this.prisma.department.findMany({ where: { isActive: true, members: { some: { userId: id } } }, select: { name: true, permissions: { select: { permission: { select: { key: true } } } } } });
    const sources: Record<string, string[]> = {};
    const add = (k: string, s: string) => { (sources[k] ??= []).push(s); };
    roles.forEach((r) => r.permissions.forEach((p) => add(p.permission.key, `Role: ${r.name}`)));
    depts.forEach((d) => d.permissions.forEach((p) => add(p.permission.key, `Department: ${d.name}`)));
    user.directPermissions.filter((d) => d.effect === 'ALLOW' && (!d.expiresAt || d.expiresAt > new Date())).forEach((d) => add(d.permission.key, 'Individual grant'));
    return {
      user,
      level: profile.level,
      canManage: actor.id !== id && outranks(actor.level, profile.level),
      effectivePermissions: [...profile.permissions].sort().map((key) => ({ key, sources: sources[key] ?? [] })),
      deniedPermissions: [...profile.denied].sort().map((key) => ({ key, overrides: sources[key] ?? [] })),
    };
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
    const role = await this.prisma.role.findUnique({ where: { id: dto.roleId }, include: { permissions: { select: { permission: { select: { key: true } } } } } });
    if (!role || role.level === 'CUSTOMER') throw invalid('Choose a staff, admin or super admin role.', 'INVALID_ROLE');
    if (!outranks(actor.level, role.level) || ((role.level === 'SUPER_ADMIN' || role.level === 'ADMIN') && !has(actor, 'roles.manage'))) {
      throw forbid('You can only create accounts below your own tier. Only a super admin can appoint administrators.', 'BEYOND_AUTHORITY');
    }
    if (!role.isSystem) this.assertDelegable(actor, role.permissions.map((p) => p.permission.key).filter((k) => k !== 'admin.access'));
    const deptIds = [...new Set((dto.departments ?? []).map((d) => d.departmentId))];
    const depts = await this.prisma.department.findMany({ where: { id: { in: deptIds }, isActive: true }, select: { id: true } });
    if (depts.length !== deptIds.length) throw notFound('Department');
    for (const id of deptIds) this.assertDelegable(actor, await this.departmentPermissionKeys(id));
    const direct = withRequirements(dto.permissions ?? []);
    this.assertDelegable(actor, direct);
    if (direct.length && !has(actor, 'permissions.manage')) throw forbid('You cannot grant individual permissions.', 'FORBIDDEN');
    if (role.level === 'SUPER_ADMIN' && deptIds.length) throw forbid('Super admins oversee departments rather than working in them.', 'SUPER_ADMIN_OVERSIGHT');

    const clash = await this.prisma.user.findFirst({ where: { OR: [{ email: dto.email }, { phone: dto.phone }] }, select: { email: true } });
    if (clash) {
      const field = clash.email === dto.email ? 'email' : 'phone';
      throw conflict('An account with these details already exists.', 'DUPLICATE_ACCOUNT', { [field]: [`An account with this ${field} already exists.`] });
    }
    const passwordHash = await hashPassword(dto.temporaryPassword);
    return this.prisma.$transaction(async (tx) => {
      const perms = await this.permissionIds(direct, tx);
      const user = await tx.user.create({
        data: {
          fullName: dto.fullName, email: dto.email, phone: dto.phone, passwordHash, mustChangePassword: true, termsAcceptedAt: new Date(),
          profile: { create: {} },
          roles: { create: { roleId: role.id } },
          departmentMemberships: { create: (dto.departments ?? []).map((d) => ({ departmentId: d.departmentId, position: d.position, addedById: actor.id })) },
          directPermissions: { create: perms.map((p) => ({ permissionId: p.id, grantedById: actor.id, reason: 'Granted when the account was created' })) },
        },
        select: STAFF_SELECT,
      });
      await this.access.assertNoConflicts([user.id], tx);
      await this.audit.record(actor, { action: 'staff.created', entityType: 'User', entityId: user.id, after: { fullName: user.fullName, email: user.email, role: role.name, departments: dto.departments ?? [], permissions: direct } }, tx);
      await tx.notification.create({ data: { userId: user.id, type: 'ACCOUNT', title: 'Welcome to the Mella team', body: 'Your staff account is ready. Set a new password the first time you sign in.' } });
      return user;
    });
  }

  private async assertNotLastSuperAdmin(userId: string, db: Tx) {
    const isSuper = await db.userRole.count({ where: { userId, role: { level: 'SUPER_ADMIN' } } });
    if (!isSuper) return;
    const others = await db.user.count({ where: { id: { not: userId }, status: 'ACTIVE', deletedAt: null, roles: { some: { role: { level: 'SUPER_ADMIN' } } } } });
    if (others === 0) throw forbid('This is the only active super admin. Appoint another one first.', 'LAST_SUPER_ADMIN');
  }

  async setStaffStatus(actor: Actor, id: string, dto: StaffStatusDto) {
    assertNotSelf(actor.id, id, 'your own account status');
    const target = await this.prisma.user.findFirst({ where: { id, ...staffWhere }, select: { id: true, status: true } });
    if (!target) throw notFound('Staff member');
    await this.assertOutranks(actor, id);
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

  /** For a colleague who forgot theirs: staff ask an admin, admins ask a super admin. */
  async resetStaffPassword(actor: Actor, id: string, dto: StaffPasswordDto) {
    assertNotSelf(actor.id, id, 'your own password here');
    if (!(await this.prisma.user.findFirst({ where: { id, ...staffWhere }, select: { id: true } }))) throw notFound('Staff member');
    await this.assertOutranks(actor, id);
    const passwordHash = await hashPassword(dto.temporaryPassword);
    return this.prisma.$transaction(async (tx) => {
      const now = new Date();
      const user = await tx.user.update({
        where: { id }, select: STAFF_SELECT,
        data: { passwordHash, passwordChangedAt: now, mustChangePassword: true, failedLoginAttempts: 0, lockedUntil: null },
      });
      await tx.session.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: now, revokedReason: 'password_reset' } });
      await clearAllLoginLocks(tx, id);
      await this.audit.record(actor, { action: 'staff.password_reset', entityType: 'User', entityId: id, metadata: { reason: dto.reason } }, tx);
      await tx.notification.create({ data: { userId: id, type: 'SECURITY', title: 'Your password was reset', body: `${actor.fullName} set a temporary password for you and signed out all your devices. If you did not ask for this, tell a super admin.` } });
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
    await this.assertOutranks(actor, userId);
    return this.prisma.$transaction(async (tx) => {
      await tx.userRole.create({ data: { userId, roleId } });
      if (role.level === 'SUPER_ADMIN' && (await tx.departmentMember.count({ where: { userId } }))) {
        throw forbid('Remove this person from their departments before making them a super admin.', 'SUPER_ADMIN_OVERSIGHT');
      }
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
    await this.assertOutranks(actor, userId);
    return this.prisma.$transaction(async (tx) => {
      if (link.role.level === 'SUPER_ADMIN') await this.assertNotLastSuperAdmin(userId, tx);
      const remaining = await tx.userRole.count({ where: { userId, roleId: { not: roleId }, role: { level: { not: 'CUSTOMER' } } } });
      if (remaining === 0) throw invalid('Staff need at least one staff role. Suspend the account instead.', 'LAST_ROLE');
      await tx.userRole.delete({ where: { userId_roleId: { userId, roleId } } });
      await this.audit.record(actor, { action: 'staff.role_removed', entityType: 'User', entityId: userId, before: { role: link.role.name } }, tx);
      return { ok: true };
    });
  }

  /**
   * ALLOW gives one person an extra permission, together with every permission it needs (lifting any
   * denial of those). DENY takes one away from them whatever its source; what depends on it stops too.
   */
  async grantPermission(actor: Actor, userId: string, dto: GrantPermissionDto) {
    assertNotSelf(actor.id, userId);
    this.assertDelegable(actor, [dto.permission]);
    const effect = dto.effect ?? 'ALLOW';
    if (dto.expiresAt && dto.expiresAt <= new Date()) throw invalid('Choose an expiry date in the future.', 'VALIDATION_FAILED', { expiresAt: ['Choose a date in the future.'] });
    const target = await this.prisma.user.findFirst({ where: { id: userId, ...staffWhere }, select: { id: true } });
    if (!target) throw notFound('Staff member');
    const profile = await this.assertOutranks(actor, userId);
    // Linked permissions the person does not already have come with their own ALLOW grant.
    const linked = effect === 'ALLOW' ? withRequirements([dto.permission]).filter((k) => k !== dto.permission && !profile.permissions.has(k)) : [];
    this.assertDelegable(actor, linked);
    return this.prisma.$transaction(async (tx) => {
      const perms = await this.permissionIds([dto.permission, ...linked], tx);
      const existing = await tx.userPermission.findMany({ where: { userId, permissionId: { in: perms.map((p) => p.id) } }, include: { permission: true } });
      let grant: Awaited<ReturnType<typeof tx.userPermission.upsert>> | undefined;
      for (const perm of perms) {
        const main = perm.key === dto.permission;
        const reason = main ? dto.reason : `Needed by ${dto.permission}`;
        const row = await tx.userPermission.upsert({
          where: { userId_permissionId: { userId, permissionId: perm.id } },
          update: { effect, reason, expiresAt: dto.expiresAt ?? null, grantedById: actor.id },
          create: { userId, permissionId: perm.id, effect, reason, expiresAt: dto.expiresAt ?? null, grantedById: actor.id },
        });
        if (main) grant = row;
      }
      await this.access.assertNoConflicts([userId], tx);
      const before = existing.find((e) => e.permission.key === dto.permission);
      await this.audit.record(actor, {
        action: effect === 'DENY' ? 'permission.denied' : 'permission.granted', entityType: 'User', entityId: userId,
        before: before ? { permission: dto.permission, effect: before.effect, expiresAt: before.expiresAt } : null,
        after: { permission: dto.permission, effect, expiresAt: dto.expiresAt ?? null, alsoGranted: linked },
        metadata: { reason: dto.reason, overridden: existing.filter((e) => e.permission.key !== dto.permission).map((e) => ({ permission: e.permission.key, effect: e.effect })) },
      }, tx);
      const what = PERMISSION_BY_KEY.get(dto.permission)?.description;
      const body = effect === 'DENY' ? `This was removed from your access: ${what}.` : `You were granted: ${what}${linked.length ? ` (together with ${linked.join(', ')})` : ''}.`;
      await tx.notification.create({ data: { userId, type: 'SECURITY', title: 'Your access changed', body } });
      return { ...grant!, alsoGranted: linked };
    });
  }

  /** Removes an individual override (grant or denial). Lifting a denial gives access back, so the same authority rules apply. */
  async revokePermission(actor: Actor, userId: string, key: string) {
    assertNotSelf(actor.id, userId);
    const grant = await this.prisma.userPermission.findFirst({ where: { userId, permission: { key } } });
    if (!grant) throw notFound('Permission grant');
    this.assertDelegable(actor, [key]);
    await this.assertOutranks(actor, userId);
    // Removing a grant also removes the individual grants that only work with it.
    const dependents = grant.effect === 'ALLOW'
      ? await this.prisma.userPermission.findMany({ where: { userId, effect: 'ALLOW', permission: { key: { in: withDependents([key]).filter((k) => k !== key) } } }, include: { permission: true } })
      : [];
    this.assertDelegable(actor, dependents.map((d) => d.permission.key));
    return this.prisma.$transaction(async (tx) => {
      await tx.userPermission.deleteMany({ where: { id: { in: [grant.id, ...dependents.map((d) => d.id)] } } });
      await this.access.assertNoConflicts([userId], tx);
      await this.audit.record(actor, {
        action: grant.effect === 'DENY' ? 'permission.denial_lifted' : 'permission.revoked', entityType: 'User', entityId: userId,
        before: { permission: key, effect: grant.effect, expiresAt: grant.expiresAt, alsoRevoked: dependents.map((d) => d.permission.key) },
      }, tx);
      return { ok: true, alsoRevoked: dependents.map((d) => d.permission.key) };
    });
  }

  /**
   * Moves a staff member between departments in one step. Only memberships change: individual grants and
   * denials stay exactly as they were.
   */
  async setStaffDepartments(actor: Actor, userId: string, dto: StaffDepartmentsDto) {
    assertNotSelf(actor.id, userId, 'your own department membership');
    const target = await this.assertOutranks(actor, userId);
    const wanted = new Map(dto.departments.map((d) => [d.departmentId, d.position]));
    if (target.level === 'SUPER_ADMIN' && wanted.size) throw forbid('Super admins oversee departments rather than working in them.', 'SUPER_ADMIN_OVERSIGHT');
    const current = await this.prisma.departmentMember.findMany({ where: { userId }, include: { department: { select: { id: true, key: true, name: true } } } });
    const depts = await this.prisma.department.findMany({ where: { id: { in: [...wanted.keys()] } }, select: { id: true, key: true, name: true, isActive: true } });
    if (depts.length !== wanted.size || depts.some((d) => !d.isActive && !current.some((c) => c.departmentId === d.id))) throw notFound('Department');
    const added = depts.filter((d) => !current.some((c) => c.departmentId === d.id));
    const removed = current.filter((c) => !wanted.has(c.departmentId));
    // Joining or leaving a department hands out or takes away its whole bundle.
    for (const id of [...added.map((d) => d.id), ...removed.map((r) => r.departmentId)]) this.assertDelegable(actor, await this.departmentPermissionKeys(id));

    return this.prisma.$transaction(async (tx) => {
      for (const r of removed) await tx.departmentMember.delete({ where: { id: r.id } });
      for (const d of added) await tx.departmentMember.create({ data: { departmentId: d.id, userId, position: wanted.get(d.id)!, addedById: actor.id } });
      for (const c of current) {
        const pos = wanted.get(c.departmentId);
        if (pos && pos !== c.position) await tx.departmentMember.update({ where: { id: c.id }, data: { position: pos } });
      }
      await this.access.assertNoConflicts([userId], tx);
      const names = new Map([...depts, ...current.map((c) => c.department)].map((d) => [d.id, d.name]));
      await this.audit.record(actor, {
        action: 'staff.departments_set', entityType: 'User', entityId: userId,
        before: current.map((c) => ({ department: c.department.key, position: c.position })),
        after: dto.departments.map((d) => ({ department: depts.find((x) => x.id === d.departmentId)!.key, position: d.position })),
      }, tx);
      if (added.length || removed.length) {
        const parts = [added.length ? `joined ${added.map((d) => d.name).join(', ')}` : '', removed.length ? `left ${removed.map((r) => names.get(r.departmentId)).join(', ')}` : ''].filter(Boolean);
        await tx.notification.create({ data: { userId, type: 'ACCOUNT', title: 'Your departments changed', body: `You ${parts.join(' and ')}. Your individual permissions are unchanged.` } });
      }
      return { ok: true };
    });
  }

  // ---------------------------------------------------------------- roles (super admins: roles.manage)

  async listRoles() {
    const roles = await this.prisma.role.findMany({
      orderBy: [{ isSystem: 'desc' }, { name: 'asc' }],
      select: { id: true, name: true, description: true, level: true, isSystem: true, createdAt: true, permissions: { select: { permission: { select: { key: true } } } }, _count: { select: { users: true } } },
    });
    return roles.map(({ permissions, _count, ...r }) => ({ ...r, permissions: permissions.map((p) => p.permission.key).sort(), userCount: _count.users }));
  }

  async createRole(actor: Actor, dto: CreateRoleDto) {
    dto.permissions = withRequirements(dto.permissions);
    this.assertDelegable(actor, dto.permissions);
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
    if (dto.permissions) {
      dto.permissions = withRequirements(dto.permissions);
      this.assertDelegable(actor, dto.permissions);
    }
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

  // ---------------------------------------------------------------- departments (organisational groups)

  async listDepartments() {
    const rows = await this.prisma.department.findMany({
      orderBy: [{ isActive: 'desc' }, { name: 'asc' }],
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

  async getDepartment(actor: Actor, id: string) {
    const d = await this.prisma.department.findUnique({
      where: { id },
      include: {
        permissions: { select: { permission: { select: { key: true } } } },
        members: { orderBy: [{ position: 'asc' }, { createdAt: 'asc' }], select: { id: true, position: true, createdAt: true, user: { select: { id: true, fullName: true, email: true, status: true } } } },
      },
    });
    if (!d) throw notFound('Department');
    return {
      ...d,
      permissions: d.permissions.map((p) => p.permission.key).sort(),
      /** What this actor may add to or remove from the department. */
      allowedPermissions: PERMISSIONS.filter((p) => canDelegate(actor.level, p.key)).map((p) => p.key),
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
    if (dto.isActive !== undefined && dto.isActive !== d.isActive) {
      // Switching a department on or off hands out or removes its whole bundle for every member.
      await this.assertOutranksMembers(actor, id);
      this.assertDelegable(actor, await this.departmentPermissionKeys(id));
    }
    if (dto.name && dto.name !== d.name && (await this.prisma.department.findFirst({ where: { name: dto.name, id: { not: id } } }))) {
      throw conflict('A department with that name already exists.', 'DUPLICATE', { name: ['A department with that name already exists.'] });
    }
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.department.update({ where: { id }, data: dto });
      if (dto.isActive === true) await this.access.assertNoConflicts((await tx.departmentMember.findMany({ where: { departmentId: id } })).map((m) => m.userId), tx);
      await this.audit.record(actor, { action: 'department.updated', entityType: 'Department', entityId: id, departmentKey: d.key, before: { name: d.name, description: d.description, isActive: d.isActive }, after: dto }, tx);
      return updated;
    });
  }

  /** Deletes a department. Members keep their individual grants; closed tasks keep their history without a department. */
  async deleteDepartment(actor: Actor, id: string) {
    const d = await this.prisma.department.findUnique({ where: { id }, include: { members: { select: { userId: true, position: true } } } });
    if (!d) throw notFound('Department');
    await this.assertOutranksMembers(actor, id);
    const keys = await this.departmentPermissionKeys(id);
    this.assertDelegable(actor, keys);
    const openTasks = await this.prisma.task.count({ where: { departmentId: id, status: { in: ['OPEN', 'IN_PROGRESS', 'BLOCKED'] } } });
    if (openTasks) throw invalid(`This department still has ${openTasks} open task${openTasks === 1 ? '' : 's'}. Reassign or close them first.`, 'DEPARTMENT_HAS_OPEN_TASKS');
    return this.prisma.$transaction(async (tx) => {
      await tx.department.delete({ where: { id } });
      await this.audit.record(actor, {
        action: 'department.deleted', entityType: 'Department', entityId: id, departmentKey: d.key,
        before: { key: d.key, name: d.name, description: d.description, permissions: keys.sort(), members: d.members },
      }, tx);
      if (d.members.length) {
        await tx.notification.createMany({ data: d.members.map((m) => ({ userId: m.userId, type: 'ACCOUNT' as const, title: 'A department was removed', body: `${d.name} was deleted. Your individual permissions are unchanged.` })) });
      }
      return { ok: true };
    });
  }

  /** Any delegable permission may be bundled into a department; areas are for display only. */
  async setDepartmentPermissions(actor: Actor, id: string, dto: DepartmentPermissionsDto) {
    const d = await this.prisma.department.findUnique({ where: { id } });
    if (!d) throw notFound('Department');
    const members = await this.assertOutranksMembers(actor, id);
    const before = await this.departmentPermissionKeys(id);
    for (const k of dto.permissions) if (!PERMISSION_BY_KEY.has(k)) throw invalid(`Unknown permission “${k}”.`, 'UNKNOWN_PERMISSION');
    // Linked permissions are always bundled together.
    const after = withRequirements(dto.permissions);
    // Only what changes needs to be within the actor's authority: a super admin's additions can stay in place.
    const changed = [...after.filter((k) => !before.includes(k)), ...before.filter((k) => !after.includes(k))];
    this.assertDelegable(actor, changed);
    return this.prisma.$transaction(async (tx) => {
      const ids = await this.permissionIds(after, tx);
      await tx.departmentPermission.deleteMany({ where: { departmentId: id } });
      await tx.departmentPermission.createMany({ data: ids.map((p) => ({ departmentId: id, permissionId: p.id, grantedById: actor.id })) });
      await this.access.assertNoConflicts(members, tx);
      await this.audit.record(actor, { action: 'department.permissions_set', entityType: 'Department', entityId: id, departmentKey: d.key, before: before.sort(), after: after.sort() }, tx);
      return { ok: true, permissions: after.sort() };
    });
  }

  async addMember(actor: Actor, departmentId: string, dto: AddMemberDto) {
    assertNotSelf(actor.id, dto.userId, 'your own department membership');
    const d = await this.prisma.department.findUnique({ where: { id: departmentId } });
    if (!d || !d.isActive) throw notFound('Department');
    const target = await this.assertOutranks(actor, dto.userId);
    if (target.level === 'SUPER_ADMIN') throw forbid('Super admins oversee departments rather than working in them.', 'SUPER_ADMIN_OVERSIGHT');
    this.assertDelegable(actor, await this.departmentPermissionKeys(departmentId));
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

  /** Positions are organisational labels: a head has no extra permissions. */
  async updateMember(actor: Actor, departmentId: string, userId: string, dto: UpdateMemberDto) {
    assertNotSelf(actor.id, userId, 'your own department position');
    const m = await this.prisma.departmentMember.findUnique({ where: { departmentId_userId: { departmentId, userId } }, include: { department: true } });
    if (!m) throw notFound('Department member');
    await this.assertOutranks(actor, userId);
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
    await this.assertOutranks(actor, userId);
    this.assertDelegable(actor, await this.departmentPermissionKeys(departmentId));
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
