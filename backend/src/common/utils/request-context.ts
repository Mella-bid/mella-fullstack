import { Request } from 'express';

export interface RequestContext {
  ip: string | null;
  userAgent: string | null;
}

export function getRequestContext(req: Request): RequestContext {
  const ua = req.headers['user-agent'];
  return { ip: req.ip ?? null, userAgent: ua ? String(ua).slice(0, 400) : null };
}

/** Small UA → label helper so the sessions list is readable. */
export function describeDevice(userAgent: string | null): string {
  if (!userAgent) return 'Unknown device';
  const os = /Windows/i.test(userAgent) ? 'Windows' : /Android/i.test(userAgent) ? 'Android'
    : /iPhone|iPad|iOS/i.test(userAgent) ? 'iOS' : /Mac OS X|Macintosh/i.test(userAgent) ? 'macOS'
    : /Linux/i.test(userAgent) ? 'Linux' : 'Unknown OS';
  const browser = /Edg\//i.test(userAgent) ? 'Edge' : /OPR\/|Opera/i.test(userAgent) ? 'Opera'
    : /Firefox\//i.test(userAgent) ? 'Firefox' : /Chrome\//i.test(userAgent) ? 'Chrome'
    : /Safari\//i.test(userAgent) ? 'Safari' : 'Browser';
  return `${browser} on ${os}`;
}
