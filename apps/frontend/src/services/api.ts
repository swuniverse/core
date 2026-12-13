import { useAuthStore } from '../stores/auth.store';

const API_BASE = '/api';

let refreshPromise: Promise<string | null> | null = null;

async function refreshAccessToken(): Promise<string | null> {
  const { refreshToken, setAuth, logout, getRememberLogin } = useAuthStore.getState();
  const rememberLogin = getRememberLogin();
  if (!refreshToken) return null;

  try {
    const res = await fetch(`${API_BASE}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    });
    if (!res.ok) {
      logout();
      window.location.href = '/login';
      return null;
    }
    const data = await res.json();
    setAuth(data.accessToken, data.refreshToken, data.user, rememberLogin);
    return data.accessToken;
  } catch {
    logout();
    window.location.href = '/login';
    return null;
  }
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

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });

  if (res.status === 401 && !isRetry && !path.startsWith('/auth/')) {
    if (!refreshPromise) {
      refreshPromise = refreshAccessToken().finally(() => {
        refreshPromise = null;
      });
    }
    const newToken = await refreshPromise;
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
        const params = new URLSearchParams({ maintenance: body.message });
        window.location.assign(`/login?${params}`);
      }
    }
    throw new ApiError(
      res.status,
      body.message || res.statusText,
      body.code,
      body,
    );
  }

  const text = await res.text();
  // Nest sends an empty body for `null`; `{}` would turn "none" into a truthy object.
  return text ? JSON.parse(text) : (null as T);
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
