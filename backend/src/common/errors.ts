import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';

export const forbid = (message: string, code = 'FORBIDDEN') => new ForbiddenException({ message, code });
export const notFound = (what: string) => new NotFoundException({ message: `${what} not found.`, code: 'NOT_FOUND' });
export const conflict = (message: string, code = 'CONFLICT', fieldErrors?: Record<string, string[]>) =>
  new ConflictException({ message, code, ...(fieldErrors ? { fieldErrors } : {}) });
export const invalid = (message: string, code = 'INVALID_STATE', fieldErrors?: Record<string, string[]>) =>
  new BadRequestException({ message, code, ...(fieldErrors ? { fieldErrors } : {}) });

/** Governance rule: nobody changes their own access, status or approvals. */
export function assertNotSelf(actorId: string, targetId: string, what = 'your own access') {
  if (actorId === targetId) throw forbid(`For security, you cannot change ${what}. Ask another administrator.`, 'SELF_ACTION_FORBIDDEN');
}

export const page = <T>(items: T[], total: number, p: number, limit: number) => ({ items, total, page: p, limit });
