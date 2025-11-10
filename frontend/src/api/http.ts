import { env } from '@/lib/env';

const tokenStorageKey = env.tokenStorageKey;
const refreshTokenStorageKey = env.refreshTokenStorageKey;

const canUseStorage = () =>
  typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';

const readStorage = (key: string): string | null => {
  if (!canUseStorage()) {
    return null;
  }
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
};

const writeStorage = (key: string, value: string | null) => {
  if (!canUseStorage()) {
    return;
  }
  try {
    if (value === null) {
      window.localStorage.removeItem(key);
    } else {
      window.localStorage.setItem(key, value);
    }
  } catch {
    // 忽略本地存储异常，避免影响逻辑
  }
};

let authToken: string | null = null;
let refreshToken: string | null = null;
let refreshPromise: Promise<string | null> | null = null;

type HttpError = Error & { status?: number };

type TokenListener = (token: string | null) => void;
const tokenListeners = new Set<TokenListener>();

export const setAuthToken = (token: string | null) => {
  authToken = token;
  writeStorage(tokenStorageKey, token);
  tokenListeners.forEach((listener) => listener(token));
};

export const setRefreshToken = (token: string | null) => {
  refreshToken = token;
  writeStorage(refreshTokenStorageKey, token);
};

export const subscribeAuthToken = (listener: TokenListener) => {
  tokenListeners.add(listener);
  return () => tokenListeners.delete(listener);
};

const getStoredAccessToken = () => authToken ?? readStorage(tokenStorageKey);
const getStoredRefreshToken = () => refreshToken ?? readStorage(refreshTokenStorageKey);

const persistTokens = (nextAccessToken: string, nextRefreshToken?: string) => {
  setAuthToken(nextAccessToken);
  if (nextRefreshToken) {
    setRefreshToken(nextRefreshToken);
  }
};

export const clearStoredTokens = () => {
  setAuthToken(null);
  setRefreshToken(null);
};

const extractResponseData = async (response: Response) => {
  if (response.status === 204) {
    return {};
  }
  const payload = await response.json();
  if (payload && typeof payload === 'object' && 'data' in payload) {
    return payload.data ?? {};
  }
  return payload;
};

const handleRefreshFailure = () => {
  clearStoredTokens();
  window.location.href = '/';
};

const refreshAccessToken = async (): Promise<string | null> => {
  if (refreshPromise) {
    return refreshPromise;
  }

  refreshPromise = (async () => {
    const storedRefreshToken = getStoredRefreshToken();
    if (!storedRefreshToken) {
      return null;
    }

    const res = await fetch(`${env.apiBase}/api/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: storedRefreshToken }),
      credentials: 'include'
    });

    if (!res.ok) {
      return null;
    }

    const data = await extractResponseData(res);
    const nextAccessToken = data?.accessToken;
    if (!nextAccessToken) {
      return null;
    }
    const nextRefreshToken = data?.refreshToken ?? storedRefreshToken;

    persistTokens(nextAccessToken, nextRefreshToken);
    return nextAccessToken;
  })()
    .catch(() => null)
    .finally(() => {
      refreshPromise = null;
    });

  return refreshPromise;
};

type RequestOptions = {
  method?: string;
  body?: unknown;
  signal?: AbortSignal;
  skipAuthRefresh?: boolean;
};

export async function apiFetch<T>(
  path: string,
  options: RequestOptions = {},
  attempt = 0
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json'
  };

  const token = getStoredAccessToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${env.apiBase}${path}`, {
    method: options.method ?? 'GET',
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined,
    signal: options.signal,
    credentials: 'include'
  });

  if (res.status === 401 && attempt === 0 && options.skipAuthRefresh !== true) {
    const refreshed = await refreshAccessToken();
    if (refreshed) {
      return apiFetch<T>(path, options, attempt + 1);
    }
    handleRefreshFailure();
    const unauthorized: HttpError = new Error('Unauthorized');
    unauthorized.status = 401;
    throw unauthorized;
  }

  if (!res.ok) {
    const error: HttpError = new Error(res.statusText);
    error.status = res.status;
    throw error;
  }

  if (res.status === 204) {
    return {} as T;
  }

  return (await res.json()) as T;
}
