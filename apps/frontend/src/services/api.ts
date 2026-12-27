import { catalogReady } from '../lib/catalog-translations';
import { serverText, translatePayload } from '../lib/server-text';
import { useAuthStore } from '../stores/auth.store';

const API_BASE = '/api';

let refreshPromise: Promise<string | null> | null = null;

/** Tokens other tabs may have written since this tab last looked. */
async function syncFromStorage(): Promise<void> {
  await useAuthStore.persist.rehydrate();
}

async function refreshAccessToken(
  failedAccessToken: string | null,
  isRetry = false,
): Promise<string | null> {
  await syncFromStorage();
  const { accessToken, refreshToken, setAuth, logout, getRememberLogin } =
    useAuthStore.getState();
  // Another tab already refreshed while we waited for the lock.
  if (accessToken && accessToken !== failedAccessToken) return accessToken;
  if (!refreshToken) return null;

  let res: Response;
  try {
    res = await fetch(`${API_BASE}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    });
  } catch {
    return null; // Network failure: stay logged in and retry later.
  }
  if (res.status >= 500) return null;
  if (!res.ok) {
    // The token may have been rotated by another tab in the meantime.
    await syncFromStorage();
    const latest = useAuthStore.getState();
    if (!isRetry && latest.refreshToken && latest.refreshToken !== refreshToken) {
      return refreshAccessToken(failedAccessToken, true);
    }
    logout();
    window.location.href = '/login';
    return null;
  }
  const data = await res.json();
  setAuth(data.accessToken, data.refreshToken, data.user, getRememberLogin());
  return data.accessToken;
}

/** Serialises refreshes across tabs where the browser supports Web Locks. */
async function refreshWithLock(failedAccessToken: string | null): Promise<string | null> {
  const run = () => refreshAccessToken(failedAccessToken);
  if (typeof navigator === 'undefined' || !navigator.locks) return run();
  return await navigator.locks.request('swu-refresh', run);
}

function refreshOnce(failedAccessToken: string | null): Promise<string | null> {
  refreshPromise ??= refreshWithLock(failedAccessToken).finally(() => {
    refreshPromise = null;
  });
  return refreshPromise;
}

/** Milliseconds until the token expires; 0 when unreadable. */
function tokenLifetime(token: string): number {
  try {
    const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(payload)).exp * 1000 - Date.now();
  } catch {
    return 0;
  }
}

/** The access token, refreshed first when it is about to expire. */
export async function getFreshAccessToken(): Promise<string | null> {
  const { accessToken } = useAuthStore.getState();
  if (accessToken && tokenLifetime(accessToken) > 30_000) return accessToken;
  return (await refreshOnce(accessToken).catch(() => null)) ?? accessToken;
}

/** Validation errors come as a list, everything else as one text. */
function errorMessage(message: unknown): string {
  return (Array.isArray(message) ? message : [message ?? ''])
    .map((text) => serverText(String(text)))
    .join('\n');
}

async function request<T>(
  path: string,
  options: RequestInit = {},
  isRetry = false,
): Promise<T> {
  const { accessToken } = useAuthStore.getState();

  // The browser sets the multipart boundary itself for FormData bodies.
  const headers: Record<string, string> = {
    ...(options.body instanceof FormData
      ? {}
      : { 'Content-Type': 'application/json' }),
    ...((options.headers as Record<string, string>) || {}),
  };

  if (accessToken) {
    headers['Authorization'] = `Bearer ${accessToken}`;
  }

  const [res] = await Promise.all([
    fetch(`${API_BASE}${path}`, { ...options, headers }),
    catalogReady(),
  ]);

  if (res.status === 401 && !isRetry && !path.startsWith('/auth/')) {
    const newToken = await refreshOnce(accessToken);
    if (newToken) {
      return request<T>(path, options, true);
    }
  }

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    if (res.status === 403 && body.code === 'GAME_MAINTENANCE') {
      // Ausloggen, sonst laedt das Dashboard sofort wieder, bekommt erneut
      // 403 und die Seite reloaded endlos.
      useAuthStore.getState().logout();
      if (window.location.pathname !== '/login') {
        const params = new URLSearchParams({ maintenance: errorMessage(body.message) });
        window.location.assign(`/login?${params}`);
      }
    }
    throw new ApiError(
      res.status,
      errorMessage(body.message) || res.statusText,
      body.code,
      translatePayload(body, path),
    );
  }

  const text = await res.text();
  // Nest sends an empty body for `null`; `{}` would turn "none" into a truthy object.
  return text ? translatePayload(JSON.parse(text) as T, path) : (null as T);
}

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string,
    public details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export const api = {
  get: <T>(path: string, options?: RequestInit) => request<T>(path, options),
  post: <T, B = unknown>(path: string, body: B) =>
    request<T>(path, { method: 'POST', body: JSON.stringify(body) }),
  postForm: <T>(path: string, body: FormData) =>
    request<T>(path, { method: 'POST', body }),
  put: <T, B = unknown>(path: string, body: B) =>
    request<T>(path, { method: 'PUT', body: JSON.stringify(body) }),
  patch: <T, B = unknown>(path: string, body: B) =>
    request<T>(path, { method: 'PATCH', body: JSON.stringify(body) }),
  delete: <T>(path: string, options?: RequestInit) =>
    request<T>(path, { ...options, method: 'DELETE' }),
};
