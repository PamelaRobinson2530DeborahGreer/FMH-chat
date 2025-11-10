import clsx from 'clsx';
import React from 'react';

import { useChatStore } from '@/store/chatStore';
import { Channel } from '@/types';

interface Props {
  channel: Channel;
}

export const ChannelListItem: React.FC<Props> = ({ channel }) => {
  const currentId = useChatStore((state) => state.currentChannelId);
  const select = useChatStore((state) => state.channelsActions.select);

  const selected = currentId === channel.id;

  return (
    <button
      onClick={() => select(channel.id)}
      className={clsx(
        'w-full rounded-2xl p-4 text-left transition',
        selected
          ? 'bg-white shadow-soft ring-1 ring-accent/30'
          : 'bg-transparent hover:bg-white/60'
      )}
    >
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium text-text"># {channel.name}</span>
        <span className="text-xs text-muted">
          {channel.lastMessageAt ? new Date(channel.lastMessageAt).toLocaleTimeString() : '--'}
        </span>
      </div>
      <div className="mt-1 text-xs text-muted">{channel.description ?? ''}</div>
      {channel.unreadCount ? (
        <span className="mt-2 inline-flex min-w-[1.25rem] items-center justify-center rounded-full bg-accent px-2 py-0.5 text-xs text-white">
          {channel.unreadCount}
        </span>
      ) : null}
    </button>
  );
};
