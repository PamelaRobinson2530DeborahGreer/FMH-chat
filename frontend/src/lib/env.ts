const getEnv = (key: string, fallback?: string): string => {
  const value = import.meta.env[key as keyof ImportMetaEnv] as string | undefined;
  if (value === undefined || value === '') {
    if (fallback !== undefined) return fallback;
    throw new Error(`Missing environment variable: ${key}`);
  }
  return value;
};

export const env = {
  apiBase: getEnv('VITE_API_BASE'),
  socketPath: getEnv('VITE_SOCKET_PATH', '/socket.io'),
  tokenStorageKey: getEnv('VITE_TOKEN_STORAGE_KEY', 'fmh_token'),
  refreshTokenStorageKey: getEnv('VITE_REFRESH_TOKEN_STORAGE_KEY', 'fmh_refresh_token')
};
