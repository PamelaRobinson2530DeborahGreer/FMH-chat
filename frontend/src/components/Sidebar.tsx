import { Plus, Search, Settings } from 'lucide-react';
import React, { useMemo, useState } from 'react';

import { useChatStore } from '@/store/chatStore';
import { useNotifications } from '@/ui/NotificationProvider';

import { DiscoverDrawer } from './DiscoverDrawer';
import { ProfileDrawer } from './ProfileDrawer';
import { ChannelList } from './channels/ChannelList';

export const Sidebar: React.FC = () => {
  const [query, setQuery] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [creating, setCreating] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [discoverOpen, setDiscoverOpen] = useState(false);
  const channels = useChatStore((state) => state.channels);
  const user = useChatStore((state) => state.user);
  const createChannel = useChatStore((state) => state.channelsActions.create);
  const { push } = useNotifications();

  const filtered = useMemo(() => {
    if (!query) return channels;
    const lower = query.toLowerCase();
    return channels.filter((channel) => channel.name.toLowerCase().includes(lower));
  }, [channels, query]);

  const resetForm = () => {
    setShowCreate(false);
    setNewName('');
    setNewDescription('');
  };

  const handleCreate = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!newName.trim()) {
      push('请输入频道名称', 'error');
      return;
    }
    setCreating(true);
    try {
      await createChannel({ name: newName.trim(), description: newDescription.trim() || undefined });
      push('频道创建成功', 'info');
      resetForm();
    } catch (error) {
      push((error as Error).message ?? '创建频道失败', 'error');
    } finally {
      setCreating(false);
    }
  };

  return (
    <>
      <aside className="flex h-full w-80 flex-col rounded-r-[32px] bg-sidebar p-6 shadow-soft">
      <div className="mb-6 flex items-center justify-between">
        <div className="text-lg font-semibold text-text">FMH Chat</div>
        <button
          type="button"
          onClick={() => setShowCreate((prev) => !prev)}
          className="inline-flex items-center gap-1 rounded-full bg-accent/10 px-3 py-1 text-xs font-medium text-accent transition hover:bg-accent/20"
        >
          <Plus size={14} />
          新建
        </button>
      </div>
      <button
        type="button"
        onClick={() => setProfileOpen(true)}
        className="mb-4 flex items-center gap-3 rounded-2xl bg-white/80 px-3 py-2 text-left text-sm text-text shadow-soft hover:bg-white"
      >
        <Settings size={16} className="text-accent" />
        <div>
          <div className="font-medium">{user?.username ?? '未登录'}</div>
          <div className="text-xs text-muted">{user?.email ?? '点击打开设置'}</div>
        </div>
      </button>

      {showCreate && (
        <form onSubmit={handleCreate} className="mb-6 rounded-2xl bg-white/90 p-4 shadow-soft">
          <div className="mb-3">
            <label className="mb-1 block text-xs font-medium text-muted">频道名称</label>
            <input
              value={newName}
              onChange={(event) => setNewName(event.target.value)}
              className="w-full rounded-xl border border-white/80 px-3 py-2 text-sm focus:border-accent focus:outline-none"
              placeholder="例如：产品讨论组"
              required
            />
          </div>
          <div className="mb-3">
            <label className="mb-1 block text-xs font-medium text-muted">简介（可选）</label>
            <textarea
              value={newDescription}
              onChange={(event) => setNewDescription(event.target.value)}
              className="w-full rounded-xl border border-white/80 px-3 py-2 text-sm focus:border-accent focus:outline-none"
              rows={2}
              placeholder="描述一下这个频道的用途"
            />
          </div>
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={creating}
              className="flex-1 rounded-full bg-accent px-3 py-2 text-sm text-white transition hover:bg-accent/90 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {creating ? '创建中...' : '创建频道'}
            </button>
            <button
              type="button"
              onClick={resetForm}
              className="rounded-full px-3 py-2 text-sm text-muted transition hover:text-text"
            >
              取消
            </button>
          </div>
        </form>
      )}

      <div className="relative mb-6">
        <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
        <input
          className="w-full rounded-full bg-white py-2.5 pl-10 pr-4 text-sm text-text shadow-soft focus:outline-none focus:ring-2 focus:ring-accent/40"
          placeholder="搜索频道..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      <button
        type="button"
        onClick={() => setDiscoverOpen(true)}
        className="mb-4 rounded-full border border-dashed border-accent/40 px-4 py-2 text-xs text-accent transition hover:bg-accent/10"
      >
        🔍 去发现频道
      </button>
      <ChannelList
        channels={filtered}
        onCreateRequest={() => setShowCreate(true)}
        onDiscover={() => setDiscoverOpen(true)}
      />
    </aside>
      <ProfileDrawer open={profileOpen} onClose={() => setProfileOpen(false)} />
      <DiscoverDrawer
        open={discoverOpen}
        onClose={() => setDiscoverOpen(false)}
        onCreateChannel={() => {
          setDiscoverOpen(false);
          setShowCreate(true);
        }}
      />
    </>
  );
};
