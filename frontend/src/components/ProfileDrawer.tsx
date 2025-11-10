import React, { useEffect, useMemo, useState } from 'react';

import {
  changePassword,
  fetchProfile,
  listSessions,
  revokeSession,
  updateProfile
} from '@/api';
import { useChatStore } from '@/store/chatStore';
import { UserSession } from '@/types';
import { useNotifications } from '@/ui/NotificationProvider';

interface ProfileDrawerProps {
  open: boolean;
  onClose: () => void;
}

const fileToBase64 = (file: File): Promise<string> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
};

export const ProfileDrawer: React.FC<ProfileDrawerProps> = ({ open, onClose }) => {
  const user = useChatStore((state) => state.user);
  const logout = useChatStore((state) => state.auth.logout);
  const { push } = useNotifications();

  const [loading, setLoading] = useState(false);
  const [sessions, setSessions] = useState<UserSession[]>([]);
  const [profileName, setProfileName] = useState(user?.username ?? '');
  const [avatarPreview, setAvatarPreview] = useState<string | undefined>(user?.avatar);
  const [avatarFile, setAvatarFile] = useState<string | undefined>(undefined);
  const [savingProfile, setSavingProfile] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [changingPassword, setChangingPassword] = useState(false);

  const canSubmitProfile = useMemo(() => {
    if (!profileName.trim()) return false;
    if (!user) return false;
    return (
      avatarFile !== undefined ||
      avatarPreview !== user.avatar ||
      profileName.trim() !== (user.username ?? '')
    );
  }, [avatarFile, avatarPreview, profileName, user]);

  useEffect(() => {
    if (!open) return;
    const load = async () => {
      setLoading(true);
      try {
        const [profile, sessionList] = await Promise.all([fetchProfile(), listSessions()]);
        useChatStore.setState({ user: profile });
        setProfileName(profile.username ?? '');
        setAvatarPreview(profile.avatar);
        setAvatarFile(undefined);
        setSessions(sessionList);
      } catch (error) {
        push((error as Error).message ?? '加载个人信息失败', 'error');
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, [open, push]);

  const handleAvatarInput = async (file?: File) => {
    if (!file) {
      setAvatarFile(undefined);
      setAvatarPreview(user?.avatar);
      return;
    }
    try {
      const base64 = await fileToBase64(file);
      setAvatarFile(base64);
      setAvatarPreview(base64);
    } catch (error) {
      push('头像读取失败', 'error');
    }
  };

  const handleSaveProfile = async () => {
    if (!canSubmitProfile) return;
    setSavingProfile(true);
    try {
      const updated = await updateProfile({
        username: profileName.trim(),
        avatarFile,
        avatar: avatarFile ? undefined : avatarPreview
      });
      useChatStore.setState({ user: updated });
      setAvatarFile(undefined);
      push('资料已更新', 'info');
    } catch (error) {
      push((error as Error).message ?? '更新失败', 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const handlePasswordChange = async () => {
    if (!currentPassword || !newPassword || newPassword !== confirmPassword) {
      push('请填写完整并确保两次密码一致', 'error');
      return;
    }
    setChangingPassword(true);
    try {
      await changePassword({ currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      push('密码已更新', 'info');
    } catch (error) {
      push((error as Error).message ?? '修改密码失败', 'error');
    } finally {
      setChangingPassword(false);
    }
  };

  const handleRevokeSession = async (sessionId: string) => {
    try {
      await revokeSession(sessionId);
      push('会话已退出', 'info');
      const updatedSessions = await listSessions();
      setSessions(updatedSessions);
    } catch (error) {
      push((error as Error).message ?? '退出会话失败', 'error');
    }
  };

  const handleLogout = () => {
    logout();
    push('已退出当前账号', 'info');
    onClose();
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div className="absolute right-0 top-0 flex h-full w-full max-w-md flex-col bg-white shadow-xl">
        <div className="flex items-center justify-between border-b px-6 py-4">
          <div>
            <h2 className="text-lg font-semibold text-text">个人设置</h2>
            <p className="text-xs text-muted">管理个人资料与安全</p>
          </div>
          <button onClick={onClose} className="text-sm text-muted hover:text-text">
            关闭
          </button>
        </div>

        <div className="flex-1 space-y-8 overflow-y-auto px-6 py-6">
          <section>
            <h3 className="mb-3 text-sm font-semibold text-text">基本资料</h3>
            {loading && (
              <p className="text-xs text-muted">正在加载...</p>
            )}
            {!loading && (
              <div className="space-y-4">
                <div>
                  <label className="mb-1 block text-xs text-muted">昵称</label>
                  <input
                    value={profileName}
                    onChange={(e) => setProfileName(e.target.value)}
                    className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm focus:border-accent focus:outline-none"
                    placeholder="输入昵称"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-muted">头像</label>
                  <div className="flex items-center gap-4">
                    <img
                      src={avatarPreview || user?.avatar || 'https://via.placeholder.com/64'}
                      alt="avatar"
                      className="h-16 w-16 rounded-full border object-cover"
                    />
                    <div className="space-y-2 text-xs text-muted">
                      <label className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-accent/10 px-3 py-1 text-accent">
                        上传图片
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(event) => handleAvatarInput(event.target.files?.[0])}
                        />
                      </label>
                      <button
                        type="button"
                        className="text-muted underline decoration-dotted"
                        onClick={() => handleAvatarInput(undefined)}
                      >
                        使用默认头像
                      </button>
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={!canSubmitProfile || savingProfile}
                  onClick={() => void handleSaveProfile()}
                  className="w-full rounded-full bg-accent px-4 py-2 text-sm font-medium text-white transition hover:bg-accent/90 disabled:cursor-not-allowed disabled:bg-accent/40"
                >
                  {savingProfile ? '保存中...' : '保存资料'}
                </button>
              </div>
            )}
          </section>

          <section>
            <h3 className="mb-3 text-sm font-semibold text-text">退出登录</h3>
            <p className="mb-3 text-xs text-muted">
              清除当前设备上的会话信息，并返回登录页。
            </p>
            <button
              type="button"
              onClick={handleLogout}
              className="w-full rounded-full border border-red-200 px-4 py-2 text-sm font-medium text-red-500 transition hover:bg-red-50"
            >
              退出当前账号
            </button>
          </section>

          <section>
            <h3 className="mb-3 text-sm font-semibold text-text">修改密码</h3>
            <div className="space-y-3">
              <input
                type="password"
                placeholder="当前密码"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm focus:border-accent focus:outline-none"
              />
              <input
                type="password"
                placeholder="新密码"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm focus:border-accent focus:outline-none"
              />
              <input
                type="password"
                placeholder="确认新密码"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm focus:border-accent focus:outline-none"
              />
              <button
                type="button"
                onClick={() => void handlePasswordChange()}
                disabled={changingPassword}
                className="w-full rounded-full border border-accent px-4 py-2 text-sm font-medium text-accent transition hover:bg-accent/5 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {changingPassword ? '提交中...' : '更新密码'}
              </button>
            </div>
          </section>

          <section>
            <h3 className="mb-3 text-sm font-semibold text-text">活跃设备</h3>
            <div className="space-y-3">
              {sessions.map((session) => (
                <div
                  key={session.id}
                  className="flex items-center justify-between rounded-xl border border-gray-200 px-3 py-2 text-xs"
                >
                  <div>
                    <div className="font-medium text-text">
                      {session.userAgent || '未知设备'}
                    </div>
                    <div className="text-muted">
                      {session.ip || 'IP 未知'} ·{' '}
                      {session.current ? '当前设备' : session.lastActive ?? '最近'}
                    </div>
                  </div>
                  <button
                    className="text-accent underline-offset-4 hover:underline"
                    onClick={() => void handleRevokeSession(session.id)}
                    disabled={session.current === false}
                  >
                    退出
                  </button>
                </div>
              ))}
              {sessions.length === 0 && (
                <p className="text-xs text-muted">暂无活跃会话。</p>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
