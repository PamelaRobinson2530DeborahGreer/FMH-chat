import { Loader2, Lock } from 'lucide-react';
import React, { useState } from 'react';

import { useChatStore } from '@/store/chatStore';
import { useNotifications } from '@/ui/NotificationProvider';

type Mode = 'login' | 'register';

interface RegisterPayload {
  username: string;
  email: string;
  password: string;
}

type ApiErrorDetail = { msg?: string; message?: string };

interface ApiErrorResponse {
  error?: {
    message?: string;
    details?: ApiErrorDetail | ApiErrorDetail[];
  };
  message?: string;
}

const registerUser = async (payload: RegisterPayload) => {
  const response = await fetch(`${import.meta.env.VITE_API_BASE}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });

  if (!response.ok) {
    let body: ApiErrorResponse | undefined;
    try {
      body = (await response.json()) as ApiErrorResponse;
    } catch {
      body = undefined;
    }

    const details = body?.error?.details;
    let detailMessage: string | undefined;
    if (Array.isArray(details)) {
      detailMessage = details
        .map((item) => item.msg ?? item.message)
        .filter((value): value is string => Boolean(value))
        .join('；');
    } else if (details) {
      detailMessage = details.msg ?? details.message;
    }

    const message =
      detailMessage ?? body?.error?.message ?? body?.message ?? response.statusText;
    throw new Error(message || '注册失败');
  }
};

export const LoginPage: React.FC = () => {
  const login = useChatStore((state) => state.auth.login);
  const loading = useChatStore((state) => state.loadingUser);
  const { push } = useNotifications();

  const [mode, setMode] = useState<Mode>('login');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSubmitting(true);
    try {
      if (mode === 'login') {
        await login(email, password);
      } else {
        await registerUser({ username, email, password });
        push('注册成功，请使用该账号登录', 'info');
        setMode('login');
      }
    } catch (error) {
      push((error as Error).message ?? (mode === 'login' ? '登录失败' : '注册失败'), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const disabled = loading || submitting;

  return (
    <div className="flex min-h-screen items-center justify-center bg-bg px-4">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-sm rounded-3xl bg-panel p-10 text-center shadow-soft"
      >
        <div className="mx-auto mb-6 flex h-14 w-14 items-center justify-center rounded-full bg-accent/10 text-accent">
          <Lock size={24} />
        </div>
        <h1 className="mb-2 text-xl font-semibold text-text">
          {mode === 'login' ? '登录 FMH Chat' : '注册新账号'}
        </h1>
        <p className="mb-6 text-sm text-muted">
          {mode === 'login' ? '输入账号密码登录系统' : '填写信息创建新账号'}
        </p>
        <div className="space-y-4 text-left">
          {mode === 'register' && (
            <div>
              <label htmlFor="register-username" className="mb-2 block text-sm text-muted">
                昵称
              </label>
              <input
                id="register-username"
                type="text"
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                className="w-full rounded-full border border-transparent bg-sidebar px-4 py-2 text-sm focus:border-accent focus:bg-white focus:outline-none"
                required
              />
            </div>
          )}
          <div>
            <label htmlFor="auth-email" className="mb-2 block text-sm text-muted">
              邮箱
            </label>
            <input
              id="auth-email"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="w-full rounded-full border border-transparent bg-sidebar px-4 py-2 text-sm focus:border-accent focus:bg-white focus:outline-none"
              required
            />
          </div>
          <div>
            <label htmlFor="auth-password" className="mb-2 block text-sm text-muted">
              密码
            </label>
            <input
              id="auth-password"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="w-full rounded-full border border-transparent bg-sidebar px-4 py-2 text-sm focus:border-accent focus:bg-white focus:outline-none"
              required
            />
            {mode === 'register' && (
              <p className="mt-1 text-xs text-muted">
                至少 8 位，需包含大小写字母和数字
              </p>
            )}
          </div>
        </div>
        <button
          type="submit"
          disabled={disabled}
          className="mt-8 inline-flex w-full items-center justify-center rounded-full bg-accent px-4 py-2 text-sm font-medium text-white transition hover:bg-accent/90 disabled:cursor-not-allowed disabled:bg-accent/50"
        >
          {disabled ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : mode === 'login' ? (
            '登录'
          ) : (
            '注册'
          )}
        </button>
        <button
          type="button"
          onClick={() => setMode((prev) => (prev === 'login' ? 'register' : 'login'))}
          className="mt-4 w-full text-sm text-accent underline-offset-4 hover:underline"
        >
          {mode === 'login' ? '没有账号？立即注册' : '已有账号？去登录'}
        </button>
      </form>
    </div>
  );
};
