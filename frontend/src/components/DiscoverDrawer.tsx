import React, { useEffect, useState } from 'react';

import { useChatStore } from '@/store/chatStore';
import { useNotifications } from '@/ui/NotificationProvider';

interface DiscoverDrawerProps {
  open: boolean;
  onClose: () => void;
  onCreateChannel?: () => void;
  onUseInvite?: () => void;
}

export const DiscoverDrawer: React.FC<DiscoverDrawerProps> = ({
  open,
  onClose,
  onCreateChannel
}) => {
  const discoverResults = useChatStore((state) => state.discoverResults);
  const loadingDiscover = useChatStore((state) => state.loadingDiscover);
  const discover = useChatStore((state) => state.channelsActions.discover);
  const joinChannel = useChatStore((state) => state.channelsActions.join);
  const acceptInvite = useChatStore((state) => state.channelsActions.acceptInvite);
  const { push } = useNotifications();

  const [query, setQuery] = useState('');
  const [tag, setTag] = useState('');
  const [inviteToken, setInviteToken] = useState('');
  const [joiningId, setJoiningId] = useState<string | null>(null);
  const [accepting, setAccepting] = useState(false);

  useEffect(() => {
    if (open) {
      void discover();
    }
  }, [open, discover]);

  if (!open) return null;

  const handleSearch = () => {
    void discover({ query, tag });
  };

  const handleJoin = async (channelId: string) => {
    setJoiningId(channelId);
    try {
      await joinChannel(channelId);
      push('已加入频道', 'info');
      onClose();
    } catch (error) {
      push((error as Error).message ?? '加入失败', 'error');
    } finally {
      setJoiningId(null);
    }
  };

  const handleAcceptInvite = async () => {
    if (!inviteToken.trim()) {
      push('请输入邀请码', 'error');
      return;
    }
    setAccepting(true);
    try {
      await acceptInvite(inviteToken.trim());
      push('已加入邀请频道', 'info');
      onClose();
    } catch (error) {
      push((error as Error).message ?? '使用邀请码失败', 'error');
    } finally {
      setAccepting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div className="absolute right-0 top-0 flex h-full w-full max-w-2xl flex-col bg-white shadow-xl">
        <div className="flex items-center justify-between border-b px-6 py-4">
          <div>
            <h2 className="text-lg font-semibold text-text">发现频道</h2>
            <p className="text-xs text-muted">加入公开频道或使用邀请码</p>
          </div>
          <button onClick={onClose} className="text-sm text-muted hover:text-text">
            关闭
          </button>
        </div>

        <div className="flex flex-col gap-6 overflow-y-auto px-6 py-6">
          <section>
            <div className="flex flex-wrap items-center gap-3">
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="搜索频道"
                className="flex-1 rounded-full border border-gray-200 px-4 py-2 text-sm focus:border-accent focus:outline-none"
              />
              <input
                value={tag}
                onChange={(e) => setTag(e.target.value)}
                placeholder="标签（可选）"
                className="rounded-full border border-gray-200 px-4 py-2 text-sm focus:border-accent focus:outline-none"
              />
              <button
                onClick={handleSearch}
                className="rounded-full bg-accent px-4 py-2 text-sm font-medium text-white transition hover:bg-accent/90"
              >
                搜索
              </button>
            </div>
          </section>

          <section>
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-text">推荐频道</h3>
              {onCreateChannel && (
                <button
                  className="text-xs text-accent underline-offset-4 hover:underline"
                  onClick={onCreateChannel}
                >
                  创建自己的频道
                </button>
              )}
            </div>
            {loadingDiscover ? (
              <p className="text-xs text-muted">正在加载...</p>
            ) : (
              <div className="space-y-3">
                {discoverResults.length === 0 && (
                  <p className="text-xs text-muted">没有找到匹配的频道</p>
                )}
                {discoverResults.map((channel) => (
                  <div
                    key={channel.id}
                    className="flex items-center justify-between rounded-xl border border-gray-200 px-4 py-3"
                  >
                    <div>
                      <div className="text-sm font-semibold text-text"># {channel.name}</div>
                      <div className="text-xs text-muted">{channel.description ?? '暂无简介'}</div>
                      {channel.tags && channel.tags.length > 0 && (
                        <div className="mt-1 flex flex-wrap gap-1 text-[10px] text-accent">
                          {channel.tags.map((tagItem) => (
                            <span key={tagItem} className="rounded-full bg-accent/10 px-2 py-0.5">
                              #{tagItem}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                    <button
                      disabled={channel.joined || joiningId === channel.id}
                      onClick={() => void handleJoin(channel.id)}
                      className="rounded-full bg-accent px-4 py-2 text-xs font-medium text-white transition hover:bg-accent/90 disabled:cursor-not-allowed disabled:bg-accent/40"
                    >
                      {channel.joined
                        ? '已加入'
                        : joiningId === channel.id
                          ? '加入中...'
                          : '加入'}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section>
            <h3 className="mb-3 text-sm font-semibold text-text">使用邀请码</h3>
            <div className="flex flex-wrap items-center gap-3">
              <input
                value={inviteToken}
                onChange={(e) => setInviteToken(e.target.value)}
                placeholder="输入邀请码"
                className="flex-1 rounded-full border border-gray-200 px-4 py-2 text-sm focus:border-accent focus:outline-none"
              />
              <button
                onClick={() => void handleAcceptInvite()}
                disabled={accepting}
                className="rounded-full border border-accent px-4 py-2 text-sm font-medium text-accent transition hover:bg-accent/10 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {accepting ? '加入中...' : '使用邀请码'}
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
