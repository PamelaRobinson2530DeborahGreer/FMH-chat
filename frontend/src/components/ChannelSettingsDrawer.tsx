import React, { useEffect, useMemo, useState } from 'react';

import {
  createChannelInvite,
  deleteChannel as deleteChannelApi,
  fetchChannelDetail,
  leaveChannel as leaveChannelApi,
  updateChannelInfo
} from '@/api';
import { Channel, ChannelMember } from '@/types';
import { useChatStore } from '@/store/chatStore';
import { useNotifications } from '@/ui/NotificationProvider';

interface ChannelSettingsDrawerProps {
  open: boolean;
  channelId?: string | null;
  onClose: () => void;
}

const roleLabelMap: Record<string, string> = {
  owner: '拥有者',
  admin: '管理员',
  moderator: '版主',
  member: '成员'
};

export const ChannelSettingsDrawer: React.FC<ChannelSettingsDrawerProps> = ({
  open,
  channelId,
  onClose
}) => {
  const [detail, setDetail] = useState<Channel | null>(null);
  const [members, setMembers] = useState<ChannelMember[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [inviteToken, setInviteToken] = useState<string | null>(null);
  const [inviteExpires, setInviteExpires] = useState(24);
  const [inviting, setInviting] = useState(false);
  const { push } = useNotifications();
  const upsertChannel = useChatStore((state) => state.channelsActions.upsert);
  const removeChannel = useChatStore((state) => state.channelsActions.remove);
  const currentChannel = useChatStore((state) =>
    state.channels.find((c) => c.id === state.currentChannelId)
  );
  const currentUserId = useChatStore((state) => state.user?.id);

  const fetchDetail = async (id: string) => {
    setLoading(true);
    try {
      const data = await fetchChannelDetail(id);
      setDetail(data);
      setMembers(data.members ?? []);
      setName(data.name);
      setDescription(data.description ?? '');
      upsertChannel(data);
    } catch (error) {
      push((error as Error).message ?? '加载频道信息失败', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open && channelId) {
      void fetchDetail(channelId);
    } else if (!open) {
      setDetail(null);
      setMembers([]);
    }
  }, [open, channelId]);

  const role = detail?.role ?? currentChannel?.role;
  const isOwner = role === 'owner';
  const canEdit = role === 'owner' || role === 'admin';

  const hasChanges = useMemo(() => {
    if (!detail) return false;
    return name.trim() !== detail.name || (description ?? '') !== (detail.description ?? '');
  }, [name, description, detail]);

  const handleSave = async () => {
    if (!channelId || !hasChanges) return;
    setSaving(true);
    try {
      const updated = await updateChannelInfo(channelId, {
        name: name.trim(),
        description: description.trim()
      });
      setDetail(updated);
      upsertChannel(updated);
      push('频道信息已更新', 'info');
    } catch (error) {
      push((error as Error).message ?? '更新失败', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!channelId || !isOwner) return;
    if (!window.confirm('删除频道后将无法恢复，确定继续？')) return;
    setDeleting(true);
    try {
      await deleteChannelApi(channelId);
      removeChannel(channelId);
      push('频道已删除', 'info');
      onClose();
    } catch (error) {
      push((error as Error).message ?? '删除失败', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const handleLeave = async () => {
    if (!channelId) return;
    if (!window.confirm('确定要离开该频道吗？')) return;
    setLeaving(true);
    try {
      await leaveChannelApi(channelId);
      removeChannel(channelId);
      push('已离开频道', 'info');
      onClose();
    } catch (error) {
      push((error as Error).message ?? '操作失败', 'error');
    } finally {
      setLeaving(false);
    }
  };

  if (!open || !channelId) return null;

  return (
    <div className="fixed inset-0 z-50">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div className="absolute right-0 top-0 flex h-full w-full max-w-lg flex-col bg-white shadow-xl">
        <div className="flex items-center justify-between border-b px-6 py-4">
          <div>
            <h2 className="text-lg font-semibold text-text">频道设置</h2>
            <p className="text-xs text-muted">{detail?.name ?? currentChannel?.name ?? ''}</p>
          </div>
          <button onClick={onClose} className="text-sm text-muted hover:text-text">
            关闭
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-6">
          {loading && <p className="text-xs text-muted">正在加载...</p>}

          {!loading && detail && (
            <div className="space-y-8">
              <section>
                <h3 className="mb-3 text-sm font-semibold text-text">基础信息</h3>
            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-xs text-muted">名称</label>
                <input
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      disabled={!canEdit}
                      className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm focus:border-accent focus:outline-none disabled:bg-gray-100"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-muted">简介</label>
                    <textarea
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      disabled={!canEdit}
                      rows={3}
                      className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm focus:border-accent focus:outline-none disabled:bg-gray-100"
                    />
                  </div>
                  {canEdit && (
                    <button
                      type="button"
                      disabled={!hasChanges || saving}
                      onClick={() => void handleSave()}
                      className="rounded-full bg-accent px-4 py-2 text-sm font-medium text-white transition hover:bg-accent/90 disabled:cursor-not-allowed disabled:bg-accent/40"
                    >
                      {saving ? '保存中...' : '保存修改'}
                    </button>
                  )}
              </div>
            </section>

            {canEdit && (
              <section>
                <h3 className="mb-3 text-sm font-semibold text-text">邀请成员</h3>
                <div className="space-y-2 rounded-xl border border-gray-200 p-3 text-xs text-text">
                  <div className="flex items-center gap-2">
                    <span>有效期（小时）</span>
                    <input
                      type="number"
                      min={1}
                      max={168}
                      value={inviteExpires}
                      onChange={(e) => setInviteExpires(parseInt(e.target.value) || 1)}
                      className="w-20 rounded-full border border-gray-200 px-2 py-1 text-right focus:border-accent focus:outline-none"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!channelId) return;
                      setInviting(true);
                      try {
                        const invitation = await createChannelInvite(channelId, {
                          expiresInHours: inviteExpires
                        });
                        setInviteToken(invitation.token);
                        push('邀请已生成', 'info');
                      } catch (error) {
                        push((error as Error).message ?? '生成邀请失败', 'error');
                      } finally {
                        setInviting(false);
                      }
                    }}
                    className="rounded-full bg-accent px-3 py-2 text-xs font-medium text-white transition hover:bg-accent/90 disabled:cursor-not-allowed disabled:bg-accent/40"
                    disabled={inviting}
                  >
                    {inviting ? '生成中...' : '生成邀请码'}
                  </button>
                  {inviteToken && (
                    <div className="flex items-center justify-between rounded-full bg-gray-100 px-3 py-2 text-[10px]">
                      <span className="text-muted">{inviteToken}</span>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard.writeText(inviteToken);
                          push('邀请码已复制', 'info');
                        }}
                        className="text-accent underline-offset-4 hover:underline"
                      >
                        复制
                      </button>
                    </div>
                  )}
                </div>
              </section>
            )}

              <section>
                <h3 className="mb-3 text-sm font-semibold text-text">成员 ({members.length})</h3>
                <div className="space-y-2 rounded-xl border border-gray-200 p-3">
                  {members.length === 0 && (
                    <p className="text-xs text-muted">暂无成员信息。</p>
                  )}
                  {members.map((member) => (
                    <div
                      key={member.id}
                      className="flex items-center justify-between rounded-lg px-2 py-1 text-sm text-text"
                    >
                      <div className="flex items-center gap-2">
                        <div className="h-8 w-8 rounded-full bg-muted/30" />
                        <div>
                          <div>
                            {member.name || '未命名'}
                            {member.id === currentUserId && (
                              <span className="ml-2 text-xs text-accent">(我)</span>
                            )}
                          </div>
                          {member.role && (
                            <div className="text-xs text-muted">
                              {roleLabelMap[member.role] ?? member.role}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              <section>
                <h3 className="mb-3 text-sm font-semibold text-text">危险操作</h3>
                <div className="space-y-3 rounded-xl border border-red-200 bg-red-50/60 p-3 text-xs text-red-600">
                  {!isOwner && (
                    <button
                      type="button"
                      disabled={leaving}
                      onClick={() => void handleLeave()}
                      className="w-full rounded-full border border-red-400 px-3 py-2 text-sm font-medium text-red-600 transition hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {leaving ? '处理中...' : '离开频道'}
                    </button>
                  )}
                  {isOwner && (
                    <button
                      type="button"
                      disabled={deleting}
                      onClick={() => void handleDelete()}
                      className="w-full rounded-full bg-red-500 px-3 py-2 text-sm font-medium text-white transition hover:bg-red-600 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {deleting ? '处理中...' : '删除频道'}
                    </button>
                  )}
                </div>
              </section>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
