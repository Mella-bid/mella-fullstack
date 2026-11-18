import { Injectable } from '@nestjs/common';
import { Prisma, TaskPriority, TaskStatus } from '@prisma/client';
import { IsDate, IsEnum, IsIn, IsOptional, IsString, IsUUID, Length, MaxLength } from 'class-validator';
import { PrismaService } from '../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { Actor } from '../common/decorators';
import { Note, ToDate } from '../common/admin-dto';
import { PaginationDto } from '../common/pagination.dto';
import { TrimString } from '../common/validators';
import { forbid, invalid, notFound, page } from '../common/errors';
import { has, isHeadOf, isMemberOf } from '../access/access.types';

export class CreateTaskDto {
  @TrimString() @IsString() @Length(3, 140) title: string;
  @TrimString() @IsString() @Length(3, 4000) description: string;
  @IsOptional() @IsEnum(TaskPriority) priority?: TaskPriority;
  @IsUUID() departmentId: string;
  @IsOptional() @IsUUID() assigneeId?: string;
  @IsOptional() @ToDate() @IsDate() dueAt?: Date;
  @IsOptional() @IsString() @MaxLength(40) entityType?: string;
  @IsOptional() @IsString() @MaxLength(80) entityId?: string;
}

export class UpdateTaskDto {
  @IsOptional() @TrimString() @IsString() @Length(3, 140) title?: string;
  @IsOptional() @TrimString() @IsString() @Length(3, 4000) description?: string;
  @IsOptional() @IsEnum(TaskPriority) priority?: TaskPriority;
  @IsOptional() @IsEnum(TaskStatus) status?: TaskStatus;
  @IsOptional() @IsUUID() assigneeId?: string | null;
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
  @IsOptional() @IsEnum(TaskPriority) priority?: TaskPriority;
}

const INCLUDE = {
  department: { select: { id: true, key: true, name: true } },
  assignee: { select: { id: true, fullName: true } },
  createdBy: { select: { id: true, fullName: true } },
} satisfies Prisma.TaskInclude;

const OPEN_STATUSES: TaskStatus[] = ['OPEN', 'IN_PROGRESS', 'BLOCKED'];

/**
 * Work assignment to people or departments. Visibility follows the org chart:
 * super admins see everything; heads and task managers see their departments' tasks;
 * staff see tasks assigned to them and unassigned tasks in their departments.
 */
@Injectable()
export class TasksService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  private visibility(actor: Actor): Prisma.TaskWhereInput {
    if (actor.level === 'SUPER_ADMIN') return {};
    const managed = actor.departments.filter((d) => d.position === 'HEAD' || has(actor, 'tasks.manage')).map((d) => d.id);
    const memberOf = actor.departments.map((d) => d.id);
    return {
      OR: [
        { assigneeId: actor.id },
        { createdById: actor.id },
        { departmentId: { in: managed } },
        { departmentId: { in: memberOf }, assigneeId: null },
      ],
    };
  }

  private canManage(actor: Actor, departmentId: string, departmentKey: string, createdById?: string) {
    return actor.level === 'SUPER_ADMIN' || isHeadOf(actor, departmentKey) || (has(actor, 'tasks.manage') && isMemberOf(actor, departmentId)) || createdById === actor.id;
  }

  async list(actor: Actor, q: TaskListQuery) {
    const scope = q.scope ?? 'mine';
    const where: Prisma.TaskWhereInput = {
      AND: [
        this.visibility(actor),
        scope === 'mine' ? { assigneeId: actor.id } : scope === 'created' ? { createdById: actor.id } : scope === 'department' ? { departmentId: { in: actor.departments.map((d) => d.id) } } : {},
        q.status ? { status: q.status } : q.state === 'closed' ? { status: { in: ['DONE', 'CANCELLED'] } } : q.state === 'open' ? { status: { in: OPEN_STATUSES } } : {},
        q.departmentId ? { departmentId: q.departmentId } : {},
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
    return { ...t, canManage: this.canManage(actor, t.departmentId, t.department.key, t.createdById) };
  }

  private async assertAssignee(departmentId: string, userId: string) {
    const m = await this.prisma.departmentMember.findUnique({ where: { departmentId_userId: { departmentId, userId } }, include: { user: { select: { status: true } } } });
    if (!m || m.user.status !== 'ACTIVE') throw invalid('Assign the task to an active member of the department.', 'VALIDATION_FAILED', { assigneeId: ['Not a member of this department.'] });
  }

  async create(actor: Actor, dto: CreateTaskDto) {
    const d = await this.prisma.department.findUnique({ where: { id: dto.departmentId } });
    if (!d || !d.isActive) throw notFound('Department');
    if (!this.canManage(actor, d.id, d.key)) throw forbid('You can only create tasks for departments you manage.');
    if (dto.dueAt && dto.dueAt < new Date()) throw invalid('Choose a deadline in the future.', 'VALIDATION_FAILED', { dueAt: ['In the past.'] });
    if (dto.assigneeId) await this.assertAssignee(d.id, dto.assigneeId);
    return this.prisma.$transaction(async (tx) => {
      const t = await tx.task.create({
        data: { title: dto.title, description: dto.description, priority: dto.priority ?? 'MEDIUM', departmentId: d.id, assigneeId: dto.assigneeId ?? null, createdById: actor.id, dueAt: dto.dueAt ?? null, entityType: dto.entityType ?? null, entityId: dto.entityId ?? null },
        include: INCLUDE,
      });
      await tx.taskEvent.create({ data: { taskId: t.id, actorId: actor.id, type: 'CREATED', toValue: t.status } });
      if (t.assigneeId) {
        await tx.taskEvent.create({ data: { taskId: t.id, actorId: actor.id, type: 'ASSIGNED', toValue: t.assignee?.fullName ?? t.assigneeId } });
        if (t.assigneeId !== actor.id) await tx.notification.create({ data: { userId: t.assigneeId, type: 'SYSTEM', title: 'New task for you', body: `${t.title} (${t.priority.toLowerCase()} priority${t.dueAt ? `, due ${t.dueAt.toISOString().slice(0, 10)}` : ''})` } });
      }
      await this.audit.record(actor, { action: 'task.created', entityType: 'Task', entityId: t.id, departmentKey: d.key, after: { title: t.title, assigneeId: t.assigneeId, priority: t.priority, dueAt: t.dueAt } }, tx);
      return t;
    });
  }

  async update(actor: Actor, id: string, dto: UpdateTaskDto) {
    const t = await this.prisma.task.findFirst({ where: { id, ...this.visibility(actor) }, include: INCLUDE });
    if (!t) throw notFound('Task');
    const manager = this.canManage(actor, t.departmentId, t.department.key, t.createdById);
    const assignee = t.assigneeId === actor.id;
    const managerOnly = ['title', 'description', 'priority', 'assigneeId', 'dueAt'].filter((k) => (dto as any)[k] !== undefined);
    if (managerOnly.length && !manager) throw forbid('Only the task manager can change its details or assignee.');
    if (dto.status && !manager && !assignee) throw forbid('Only the assignee or a manager can change the status.');
    if (dto.status === 'CANCELLED' && !manager) throw forbid('Only a manager can cancel a task.');
    if (['DONE', 'CANCELLED'].includes(t.status) && dto.status && dto.status !== t.status && !manager) throw forbid('Only a manager can reopen a closed task.');
    if (dto.assigneeId) await this.assertAssignee(t.departmentId, dto.assigneeId);

    return this.prisma.$transaction(async (tx) => {
      const data: Prisma.TaskUncheckedUpdateInput = {};
      const events: Prisma.TaskEventCreateManyInput[] = [];
      const push = (type: string, from: unknown, to: unknown) => events.push({ taskId: id, actorId: actor.id, type, fromValue: from == null ? null : String(from), toValue: to == null ? null : String(to) });
      if (dto.title !== undefined && dto.title !== t.title) { data.title = dto.title; push('UPDATED', 'title', 'title'); }
      if (dto.description !== undefined && dto.description !== t.description) { data.description = dto.description; push('UPDATED', 'description', 'description'); }
      if (dto.priority && dto.priority !== t.priority) { data.priority = dto.priority; push('PRIORITY_CHANGED', t.priority, dto.priority); }
      if (dto.dueAt !== undefined && dto.dueAt?.getTime() !== t.dueAt?.getTime()) { data.dueAt = dto.dueAt; push('DEADLINE_CHANGED', t.dueAt?.toISOString(), dto.dueAt?.toISOString()); }
      if (dto.assigneeId !== undefined && dto.assigneeId !== t.assigneeId) { data.assigneeId = dto.assigneeId; push('ASSIGNED', t.assignee?.fullName, dto.assigneeId); }
      if (dto.status && dto.status !== t.status) {
        data.status = dto.status;
        data.completedAt = dto.status === 'DONE' ? new Date() : null;
        push('STATUS_CHANGED', t.status, dto.status);
      }
      if (!events.length && !dto.note) return t;
      if (Object.keys(data).length) await tx.task.update({ where: { id }, data });
      if (dto.note) events.push({ taskId: id, actorId: actor.id, type: 'COMMENT', note: dto.note });
      await tx.taskEvent.createMany({ data: events });
      if (dto.assigneeId && dto.assigneeId !== actor.id) await tx.notification.create({ data: { userId: dto.assigneeId, type: 'SYSTEM', title: 'A task was assigned to you', body: t.title } });
      await this.audit.record(actor, { action: 'task.updated', entityType: 'Task', entityId: id, departmentKey: t.department.key, before: { status: t.status, assigneeId: t.assigneeId, priority: t.priority, dueAt: t.dueAt }, after: data }, tx);
      return tx.task.findUniqueOrThrow({ where: { id }, include: INCLUDE });
    });
  }

  async comment(actor: Actor, id: string, note: string) {
    const t = await this.prisma.task.findFirst({ where: { id, ...this.visibility(actor) } });
    if (!t) throw notFound('Task');
    return this.prisma.taskEvent.create({ data: { taskId: id, actorId: actor.id, type: 'COMMENT', note } });
  }
}
