import { ForbiddenException } from '@nestjs/common';
import { NextFunction, Request, Response } from 'express';

const UNSAFE = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * CSRF defence in depth on top of SameSite cookies: browsers always send Origin on
 * cross-origin unsafe requests, so an Origin that is not allow-listed is refused.
 */
export function originCheck(allowedOrigins: string[]) {
  const allowed = new Set(allowedOrigins);
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!UNSAFE.has(req.method)) return next();
    const origin = req.headers.origin as string | undefined;
    if (origin && !allowed.has(origin.replace(/\/$/, ''))) {
      return next(new ForbiddenException('Request origin is not allowed.'));
    }
    if (!origin && req.headers['sec-fetch-site'] === 'cross-site') {
      return next(new ForbiddenException('Cross-site requests are not allowed.'));
    }
    next();
  };
}
