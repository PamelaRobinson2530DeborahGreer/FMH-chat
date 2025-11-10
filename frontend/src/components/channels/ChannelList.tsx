import React from 'react';

import { Channel } from '@/types';

import { ChannelListItem } from './ChannelListItem';

interface Props {
  channels: Channel[];
  onCreateRequest?: () => void;
  onDiscover?: () => void;
}

export const ChannelList: React.FC<Props> = ({ channels, onCreateRequest, onDiscover }) => {
  if (channels.length === 0) {
    return (
      <div className="mt-20 text-center text-sm text-muted">
        <p className="mb-4">暂无频道</p>
        <div className="flex flex-col gap-2">
          <button
            className="rounded-full bg-accent px-4 py-2 text-white transition hover:bg-accent/90 disabled:cursor-not-allowed disabled:opacity-60"
            onClick={onCreateRequest}
            disabled={!onCreateRequest}
          >
            创建频道
          </button>
          <button
            className="rounded-full bg-accent/10 px-4 py-2 text-accent/80 transition hover:bg-accent/20 disabled:cursor-not-allowed"
            onClick={onDiscover}
            disabled={!onDiscover}
          >
            去发现频道
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-2 overflow-y-auto pr-2">
      {channels.map((channel) => (
        <ChannelListItem key={channel.id} channel={channel} />
      ))}
    </div>
  );
};
