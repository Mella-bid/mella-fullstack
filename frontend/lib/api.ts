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
const REFRESH_RACE_WAIT_MS = 750;

/** One refresh at a time, shared by every request that needs it (refresh tokens are single-use). */
function refreshSession(): Promise<boolean> {
  refreshInFlight ??= fetch(`${API_BASE}/auth/refresh`, { method: 'POST', credentials: 'include' })
    .then(async (r) => {
      if (r.ok) return true;
      // Another tab renewed the session a moment earlier: give its new cookies time to land, then retry.
      if (r.status === 409 && (await parse(r))?.code === 'REFRESH_RACE') {
        await new Promise((done) => setTimeout(done, REFRESH_RACE_WAIT_MS));
        return true;
      }
      return false;
    })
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
  const headers: Record<string, string> = {};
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
  // Sign-in, registration, refresh and sign-out answer 401 for bad credentials: never refresh for those.
  // "Who am I" is different: after the 15-minute access token lapses it must use the refresh token like any
  // other request, or a returning visitor would look signed out while their session is still valid.
  const isAuthCall = path.startsWith('/auth/') && path !== '/auth/me';
  if (res.status === 401 && !isRetry && !isAuthCall && (code === 'TOKEN_EXPIRED' || code === 'UNAUTHENTICATED')) {
    if (await refreshSession()) return api<T>(path, opts, true);
    if (typeof window !== 'undefined') window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
  }

  const message = Array.isArray(data?.message) ? data.message[0] : data?.message;
  throw new ApiError(message ?? 'Something went wrong. Please try again.', res.status, code, data?.fieldErrors);
}
