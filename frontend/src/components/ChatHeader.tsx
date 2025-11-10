import { Settings2 } from 'lucide-react';
import React, { useState } from 'react';

import { useChatStore } from '@/store/chatStore';

import { ChannelSettingsDrawer } from './ChannelSettingsDrawer';

const AvatarStack: React.FC<{ avatars?: string[] }> = ({ avatars }) => {
  if (!avatars || avatars.length === 0) {
    return (
      <div className="flex -space-x-3">
        {[0, 1, 2].map((index) => (
          <div
            key={index}
            className="h-8 w-8 rounded-full bg-muted/20 ring-2 ring-panel"
          />
        ))}
      </div>
    );
  }

  return (
    <div className="flex -space-x-3">
      {avatars.slice(0, 3).map((avatar, index) => (
        <img
          key={`${avatar}-${index}`}
          src={avatar}
          alt=""
          className="h-8 w-8 rounded-full ring-2 ring-panel"
        />
      ))}
    </div>
  );
};

export const ChatHeader: React.FC = () => {
  const channel = useChatStore((state) =>
    state.channels.find((item) => item.id === state.currentChannelId)
  );
  const avatars = React.useMemo(
    () =>
      channel?.members
        ?.map((member) => member.avatar)
        .filter((value): value is string => Boolean(value)),
    [channel?.members]
  );
  const onlineCount = useChatStore(
    (state) =>
      (state.currentChannelId && state.presenceByChannel[state.currentChannelId]?.length) ?? 0
  );
  const [settingsOpen, setSettingsOpen] = useState(false);

  return (
    <>
      <header className="flex items-center justify-between border-b border-white/60 px-8 py-6">
      <div>
        <div className="flex items-center gap-4">
          <h1 className="text-lg font-semibold text-text">{channel ? `# ${channel.name}` : '未选择频道'}</h1>
          <div className="flex items-center gap-2 text-xs text-muted">
            <span className="rounded-full bg-accent/10 px-3 py-1 text-accent">
              {channel?.memberCount ?? '?'} 成员
            </span>
            <span className="rounded-full bg-accent/10 px-3 py-1 text-accent/80">
              在线 {onlineCount}
            </span>
          </div>
        </div>
        <p className="mt-1 text-sm text-muted">
          {channel?.description ?? '选择一个频道开始聊天'}
        </p>
      </div>
      <div className="flex items-center gap-4">
        <AvatarStack avatars={avatars} />
        <button
          onClick={() => setSettingsOpen(true)}
          className="rounded-full bg-white p-2 text-muted shadow-soft"
        >
          <Settings2 size={18} />
        </button>
      </div>
    </header>
      <ChannelSettingsDrawer
        open={settingsOpen}
        channelId={channel?.id ?? null}
        onClose={() => setSettingsOpen(false)}
      />
    </>
  );
};
