import { api, ApiError } from './api';

/**
 * Step-up authentication for sensitive admin actions. When the API answers REAUTH_REQUIRED, the
 * registered handler (the password dialog in the admin shell) asks the user to confirm their
 * password, and the original request is retried once.
 */
type Handler = () => Promise<boolean>;
let handler: Handler | null = null;

export function setReauthHandler(h: Handler | null) {
  handler = h;
}

export async function withReauth<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof ApiError && e.code === 'REAUTH_REQUIRED' && handler && (await handler())) return fn();
    throw e;
  }
}

type Opts = Parameters<typeof api>[1];

/** Admin API call: same as `api`, plus transparent re-authentication. */
export const adminApi = <T>(path: string, opts?: Opts) => withReauth(() => api<T>(path, opts));
