/**
 * Single place that talks to the API. Cookies carry authentication (HTTP-only, set by the API);
 * nothing sensitive is ever read, stored or sent from JavaScript.
 */
export const API_BASE = '/api/v1';
export const SESSION_EXPIRED_EVENT = 'mella:session-expired';

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public code?: string,
    public fieldErrors?: Record<string, string[]>,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

let refreshInFlight: Promise<boolean> | null = null;

/** One refresh at a time, shared by every request that needs it (refresh tokens are single-use). */
function refreshSession(): Promise<boolean> {
  refreshInFlight ??= fetch(`${API_BASE}/auth/refresh`, { method: 'POST', credentials: 'include' })
    .then((r) => r.ok)
    .catch(() => false)
    .finally(() => { refreshInFlight = null; });
  return refreshInFlight;
}

interface Options {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  form?: FormData;
}

async function parse(res: Response) {
  const text = await res.text();
  if (!text) return undefined;
  try { return JSON.parse(text); } catch { return undefined; }
}

export async function api<T>(path: string, opts: Options = {}, isRetry = false): Promise<T> {
  // The API returns auction titles, descriptions and category names in this language when they are translated.
  const headers: Record<string, string> = typeof document !== 'undefined' && document.documentElement.lang ? { 'X-Mella-Lang': document.documentElement.lang } : {};
  let body: BodyInit | undefined;
  if (opts.form) body = opts.form;
  else if (opts.body !== undefined) { headers['Content-Type'] = 'application/json'; body = JSON.stringify(opts.body); }

  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, { method: opts.method ?? 'GET', headers, body, credentials: 'include', cache: 'no-store' });
  } catch {
    throw new ApiError('We could not reach Mella. Check your connection and try again.', 0, 'NETWORK');
  }

  const data = await parse(res);
  if (res.ok) return data as T;

  const code: string | undefined = data?.code;
  const isAuthCall = path.startsWith('/auth/');
  if (res.status === 401 && !isRetry && !isAuthCall && (code === 'TOKEN_EXPIRED' || code === 'UNAUTHENTICATED')) {
    if (await refreshSession()) return api<T>(path, opts, true);
    if (typeof window !== 'undefined') window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
  }

  const message = Array.isArray(data?.message) ? data.message[0] : data?.message;
  throw new ApiError(message ?? 'Something went wrong. Please try again.', res.status, code, data?.fieldErrors);
}
