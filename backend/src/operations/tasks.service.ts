import { Injectable } from '@nestjs/common';
import { Prisma, TaskPriority, TaskStatus } from '@prisma/client';
import { IsDate, IsEnum, IsIn, IsOptional, IsString, IsUUID, Length, MaxLength, ValidateIf } from 'class-validator';
import { PrismaService } from '../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AccessService } from '../access/access.service';
import { Actor } from '../common/decorators';
import { Note, ToDate } from '../common/admin-dto';
import { PaginationDto } from '../common/pagination.dto';
import { TrimString } from '../common/validators';
import { forbid, invalid, notFound, page } from '../common/errors';
import { has } from '../access/access.types';
import { PERMISSION_BY_KEY } from '../access/catalog';
import { notice } from '../notifications/messages';

export class CreateTaskDto {
  @TrimString() @IsString() @Length(3, 140) title: string;
  @TrimString() @IsString() @Length(3, 4000) description: string;
  @IsOptional() @IsEnum(TaskPriority) priority?: TaskPriority;
  /** A task goes to a department, a person, or both — any department and any active staff member. */
  @IsOptional() @IsUUID() departmentId?: string;
  @IsOptional() @IsUUID() assigneeId?: string;
  @IsOptional() @ToDate() @IsDate() dueAt?: Date;
  /** The permission the work needs. It is never granted by the task: the assignee must already hold it. */
  @IsOptional() @IsString() @MaxLength(60) requiredPermission?: string;
  @IsOptional() @IsString() @MaxLength(40) entityType?: string;
  @IsOptional() @IsString() @MaxLength(80) entityId?: string;
}

export class UpdateTaskDto {
  @IsOptional() @TrimString() @IsString() @Length(3, 140) title?: string;
  @IsOptional() @TrimString() @IsString() @Length(3, 4000) description?: string;
  @IsOptional() @IsEnum(TaskPriority) priority?: TaskPriority;
  @IsOptional() @IsEnum(TaskStatus) status?: TaskStatus;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsUUID() assigneeId?: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsUUID() departmentId?: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsString() @MaxLength(60) requiredPermission?: string | null;
  @IsOptional() @ToDate() @IsDate() dueAt?: Date | null;
  @IsOptional() @Note(0, 1000) note?: string;
}

export class TaskCommentDto {
  @Note(1, 2000) note: string;
}

export class TaskListQuery extends PaginationDto {
  @IsOptional() @IsIn(['mine', 'department', 'created', 'all']) scope?: 'mine' | 'department' | 'created' | 'all';
  @IsOptional() @IsEnum(TaskStatus) status?: TaskStatus;
  @IsOptional() @IsIn(['open', 'closed']) state?: 'open' | 'closed';
  @IsOptional() @IsUUID() departmentId?: string;
  @IsOptional() @IsUUID() assigneeId?: string;
  @IsOptional() @IsEnum(TaskPriority) priority?: TaskPriority;
}

const INCLUDE = {
  department: { select: { id: true, key: true, name: true } },
  assignee: { select: { id: true, fullName: true } },
  createdBy: { select: { id: true, fullName: true } },
} satisfies Prisma.TaskInclude;

const OPEN_STATUSES: TaskStatus[] = ['OPEN', 'IN_PROGRESS', 'BLOCKED'];

/**
 * Work assignment to people and/or departments, with no department boundaries:
 *  - `tasks.manage` creates, assigns and reassigns any task to any active staff member or department;
 *  - `tasks.read` (or `tasks.manage`) sees every task; everyone else sees tasks assigned to them,
 *    created by them, or given to a department they belong to;
 *  - the assignee updates progress (status, comments); the creator can also manage their own tasks.
 * A task never grants a permission. When it names one, the assignee must already hold it.
 */
@Injectable()
export class TasksService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService, private readonly access: AccessService) {}

  private seesAll(actor: Actor) {
    return has(actor, 'tasks.read') || has(actor, 'tasks.manage');
  }

  private visibility(actor: Actor): Prisma.TaskWhereInput {
    if (this.seesAll(actor)) return {};
    return {
      OR: [
        { assigneeId: actor.id },
        { createdById: actor.id },
        { departmentId: { in: actor.departments.map((d) => d.id) } },
      ],
    };
  }

  private canManage(actor: Actor, createdById?: string) {
    return has(actor, 'tasks.manage') || createdById === actor.id;
  }

  async list(actor: Actor, q: TaskListQuery) {
    const scope = q.scope ?? 'mine';
    const where: Prisma.TaskWhereInput = {
      AND: [
        this.visibility(actor),
        scope === 'mine' ? { assigneeId: actor.id } : scope === 'created' ? { createdById: actor.id } : scope === 'department' ? { departmentId: { in: actor.departments.map((d) => d.id) } } : {},
        q.status ? { status: q.status } : q.state === 'closed' ? { status: { in: ['DONE', 'CANCELLED'] } } : q.state === 'open' ? { status: { in: OPEN_STATUSES } } : {},
        q.departmentId ? { departmentId: q.departmentId } : {},
        q.assigneeId ? { assigneeId: q.assigneeId } : {},
        q.priority ? { priority: q.priority } : {},
      ],
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.task.findMany({ where, include: INCLUDE, orderBy: [{ status: 'asc' }, { priority: 'desc' }, { dueAt: { sort: 'asc', nulls: 'last' } }], skip: (q.page - 1) * q.limit, take: q.limit }),
      this.prisma.task.count({ where }),
    ]);
    const now = Date.now();
    return page(items.map((t) => ({ ...t, overdue: !!t.dueAt && t.dueAt.getTime() < now && OPEN_STATUSES.includes(t.status) })), total, q.page, q.limit);
  }

  async get(actor: Actor, id: string) {
    const t = await this.prisma.task.findFirst({ where: { id, ...this.visibility(actor) }, include: { ...INCLUDE, events: { orderBy: { createdAt: 'asc' }, include: { actor: { select: { id: true, fullName: true } } } } } });
    if (!t) throw notFound('Task');
    return { ...t, canManage: this.canManage(actor, t.createdById) };
  }

  private assertKnownPermission(key: string | null | undefined) {
    if (key && !PERMISSION_BY_KEY.has(key)) throw invalid(`Unknown permission “${key}”.`, 'VALIDATION_FAILED', { requiredPermission: ['Unknown permission.'] });
  }

  private async assertDepartment(departmentId: string) {
    const d = await this.prisma.department.findUnique({ where: { id: departmentId } });
    if (!d || !d.isActive) throw invalid('Choose an active department.', 'VALIDATION_FAILED', { departmentId: ['Not an active department.'] });
    return d;
  }

  /** Any active staff member, in any department or none — but they must already hold the permission the work needs. */
  private async assertAssignee(userId: string, requiredPermission?: string | null) {
    const u = await this.prisma.user.findUnique({ where: { id: userId }, select: { status: true, deletedAt: true, fullName: true } });
    const profile = u ? await this.access.profile(userId) : null;
    if (!u || u.deletedAt || u.status !== 'ACTIVE' || !profile || profile.level === 'CUSTOMER') {
      throw invalid('Assign the task to an active staff member.', 'VALIDATION_FAILED', { assigneeId: ['Not an active staff member.'] });
    }
    if (requiredPermission && !profile.permissions.has(requiredPermission)) {
      throw forbid(`${u.fullName} does not have “${requiredPermission}”. Tasks never grant permissions: give them the permission first, or choose someone who has it.`, 'ASSIGNEE_LACKS_PERMISSION');
    }
    return u;
  }

  async create(actor: Actor, dto: CreateTaskDto) {
    if (!dto.departmentId && !dto.assigneeId) throw invalid('Assign the task to a department, a person, or both.', 'VALIDATION_FAILED', { assigneeId: ['Choose who should do this.'] });
    if (dto.dueAt && dto.dueAt < new Date()) throw invalid('Choose a deadline in the future.', 'VALIDATION_FAILED', { dueAt: ['In the past.'] });
    this.assertKnownPermission(dto.requiredPermission);
    const d = dto.departmentId ? await this.assertDepartment(dto.departmentId) : null;
    if (dto.assigneeId) await this.assertAssignee(dto.assigneeId, dto.requiredPermission);
    return this.prisma.$transaction(async (tx) => {
      const t = await tx.task.create({
        data: {
          title: dto.title, description: dto.description, priority: dto.priority ?? 'MEDIUM', departmentId: d?.id ?? null, assigneeId: dto.assigneeId ?? null,
          createdById: actor.id, dueAt: dto.dueAt ?? null, requiredPermission: dto.requiredPermission ?? null, entityType: dto.entityType ?? null, entityId: dto.entityId ?? null,
        },
        include: INCLUDE,
      });
      await tx.taskEvent.create({ data: { taskId: t.id, actorId: actor.id, type: 'CREATED', toValue: t.status } });
      if (d) await tx.taskEvent.create({ data: { taskId: t.id, actorId: actor.id, type: 'DEPARTMENT_ASSIGNED', toValue: d.name } });
      if (t.assigneeId) {
        await tx.taskEvent.create({ data: { taskId: t.id, actorId: actor.id, type: 'ASSIGNED', toValue: t.assignee?.fullName ?? t.assigneeId } });
        if (t.assigneeId !== actor.id) await tx.notification.create({ data: { userId: t.assigneeId, type: 'SYSTEM', ...notice('staff.taskNew', { task: t.title, priority: t.priority, due: t.dueAt ? t.dueAt.toISOString().slice(0, 10) : 'none' }) } });
      }
      await this.audit.record(actor, { action: 'task.created', entityType: 'Task', entityId: t.id, departmentKey: d?.key ?? null, after: { title: t.title, departmentId: t.departmentId, assigneeId: t.assigneeId, priority: t.priority, dueAt: t.dueAt, requiredPermission: t.requiredPermission } }, tx);
      return t;
    });
  }

  async update(actor: Actor, id: string, dto: UpdateTaskDto) {
    const t = await this.prisma.task.findFirst({ where: { id, ...this.visibility(actor) }, include: INCLUDE });
    if (!t) throw notFound('Task');
    const manager = this.canManage(actor, t.createdById);
    const assignee = t.assigneeId === actor.id;
    const managerOnly = ['title', 'description', 'priority', 'assigneeId', 'departmentId', 'requiredPermission', 'dueAt'].filter((k) => (dto as any)[k] !== undefined);
    if (managerOnly.length && !manager) throw forbid('Only someone who manages tasks can change its details or assignment.');
    if (dto.status && !manager && !assignee) throw forbid('Only the assignee or a task manager can change the status.');
    if (dto.status === 'CANCELLED' && !manager) throw forbid('Only a task manager can cancel a task.');
    if (['DONE', 'CANCELLED'].includes(t.status) && dto.status && dto.status !== t.status && !manager) throw forbid('Only a task manager can reopen a closed task.');

    const nextAssignee = dto.assigneeId !== undefined ? dto.assigneeId : t.assigneeId;
    const nextDepartment = dto.departmentId !== undefined ? dto.departmentId : t.departmentId;
    const nextRequired = dto.requiredPermission !== undefined ? dto.requiredPermission : t.requiredPermission;
    if (!nextAssignee && !nextDepartment) throw invalid('A task needs a department, a person, or both.', 'VALIDATION_FAILED', { assigneeId: ['Choose who should do this.'] });
    this.assertKnownPermission(dto.requiredPermission);
    const newDept = dto.departmentId && dto.departmentId !== t.departmentId ? await this.assertDepartment(dto.departmentId) : null;
    // Re-check the assignee whenever the person or the permission the work needs changes.
    if (nextAssignee && (dto.assigneeId !== undefined || dto.requiredPermission !== undefined) && (nextAssignee !== t.assigneeId || nextRequired !== t.requiredPermission)) {
      await this.assertAssignee(nextAssignee, nextRequired);
    }

    return this.prisma.$transaction(async (tx) => {
      const data: Prisma.TaskUncheckedUpdateInput = {};
      const events: Prisma.TaskEventCreateManyInput[] = [];
      const push = (type: string, from: unknown, to: unknown) => events.push({ taskId: id, actorId: actor.id, type, fromValue: from == null ? null : String(from), toValue: to == null ? null : String(to) });
      if (dto.title !== undefined && dto.title !== t.title) { data.title = dto.title; push('UPDATED', 'title', 'title'); }
      if (dto.description !== undefined && dto.description !== t.description) { data.description = dto.description; push('UPDATED', 'description', 'description'); }
      if (dto.priority && dto.priority !== t.priority) { data.priority = dto.priority; push('PRIORITY_CHANGED', t.priority, dto.priority); }
      if (dto.dueAt !== undefined && dto.dueAt?.getTime() !== t.dueAt?.getTime()) { data.dueAt = dto.dueAt; push('DEADLINE_CHANGED', t.dueAt?.toISOString(), dto.dueAt?.toISOString()); }
      if (dto.departmentId !== undefined && dto.departmentId !== t.departmentId) { data.departmentId = dto.departmentId; push('DEPARTMENT_ASSIGNED', t.department?.name, newDept?.name ?? null); }
      if (dto.requiredPermission !== undefined && dto.requiredPermission !== t.requiredPermission) { data.requiredPermission = dto.requiredPermission; push('REQUIREMENT_CHANGED', t.requiredPermission, dto.requiredPermission); }
      let newAssigneeName: string | null = null;
      if (dto.assigneeId !== undefined && dto.assigneeId !== t.assigneeId) {
        data.assigneeId = dto.assigneeId;
        newAssigneeName = dto.assigneeId ? (await tx.user.findUnique({ where: { id: dto.assigneeId }, select: { fullName: true } }))?.fullName ?? dto.assigneeId : null;
        push(t.assigneeId ? 'REASSIGNED' : 'ASSIGNED', t.assignee?.fullName, newAssigneeName);
      }
      if (dto.status && dto.status !== t.status) {
        data.status = dto.status;
        data.completedAt = dto.status === 'DONE' ? new Date() : null;
        push('STATUS_CHANGED', t.status, dto.status);
      }
      if (!events.length && !dto.note) return t;
      if (Object.keys(data).length) await tx.task.update({ where: { id }, data });
      if (dto.note) events.push({ taskId: id, actorId: actor.id, type: 'COMMENT', note: dto.note });
      await tx.taskEvent.createMany({ data: events });
      if (dto.assigneeId && dto.assigneeId !== t.assigneeId && dto.assigneeId !== actor.id) await tx.notification.create({ data: { userId: dto.assigneeId, type: 'SYSTEM', ...notice('staff.taskAssigned', { task: t.title }) } });
      await this.audit.record(actor, {
        action: 'task.updated', entityType: 'Task', entityId: id, departmentKey: newDept?.key ?? t.department?.key ?? null,
        before: { status: t.status, departmentId: t.departmentId, assigneeId: t.assigneeId, priority: t.priority, dueAt: t.dueAt, requiredPermission: t.requiredPermission },
        after: data,
      }, tx);
      return tx.task.findUniqueOrThrow({ where: { id }, include: INCLUDE });
    });
  }

  async comment(actor: Actor, id: string, note: string) {
    const t = await this.prisma.task.findFirst({ where: { id, ...this.visibility(actor) } });
    if (!t) throw notFound('Task');
    return this.prisma.taskEvent.create({ data: { taskId: id, actorId: actor.id, type: 'COMMENT', note } });
  }
}
