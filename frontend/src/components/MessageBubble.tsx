import clsx from 'clsx';
import React from 'react';

import { useChatStore } from '@/store/chatStore';
import { Message } from '@/types';

interface Props {
  message: Message;
}

export const MessageBubble: React.FC<Props> = ({ message }) => {
  const user = useChatStore((state) => state.user);

  if (!message.text) return null;

  const isSelf = user?.id === message.authorId;
  const avatarSrc = isSelf ? user?.avatar : message.authorAvatar;
  const avatarFallback = isSelf
    ? user?.username?.[0]?.toUpperCase() ?? '我'
    : message.authorName?.[0]?.toUpperCase() ?? '?';

  const renderAvatar = (self: boolean) => {
    if (avatarSrc) {
      return (
        <img
          src={avatarSrc}
          alt={message.authorName ?? 'avatar'}
          className="h-8 w-8 rounded-full object-cover"
        />
      );
    }
    return (
      <div
        className={clsx(
          'flex h-8 w-8 items-center justify-center rounded-full text-sm font-medium',
          self ? 'bg-accent text-white' : 'bg-white text-muted'
        )}
      >
        {avatarFallback}
      </div>
    );
  };

  const displayName = isSelf ? user?.username ?? '我' : message.authorName ?? '未知用户';

  return (
    <div className={clsx('flex items-start gap-3', isSelf ? 'justify-end' : 'justify-start')}>
      {!isSelf && (
        <div className="flex flex-col items-center gap-1 text-[10px] text-muted">
          {renderAvatar(false)}
          <span>{displayName}</span>
        </div>
      )}
      <div
        className={clsx(
          'max-w-xl rounded-lg px-5 py-3 text-sm shadow-soft',
          isSelf ? 'bg-mine text-text' : 'bg-white text-text'
        )}
      >
        <div className="whitespace-pre-line leading-6">{message.text}</div>
        <div className="mt-2 text-right text-[10px] text-muted">
          {message.createdAt ? new Date(message.createdAt).toLocaleTimeString() : ''}
        </div>
      </div>
      {isSelf && (
        <div className="flex flex-col items-center gap-1 text-[10px] text-muted">
          {renderAvatar(true)}
          <span>{displayName}</span>
        </div>
      )}
    </div>
  );
};
