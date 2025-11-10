import React, { useMemo } from 'react';

import { useChatStore } from '@/store/chatStore';
import { useNotifications } from '@/ui/NotificationProvider';

import { MessageBubble } from './MessageBubble';

export const ChatWindow: React.FC = () => {
  const currentChannelId = useChatStore((state) => state.currentChannelId);
  const messages = useChatStore((state) =>
    currentChannelId ? state.messages[currentChannelId] ?? [] : []
  );
  const nextCursor = useChatStore((state) =>
    currentChannelId ? state.nextCursorByChannel[currentChannelId] : undefined
  );
  const loading = useChatStore((state) =>
    currentChannelId ? state.loadingMessages[currentChannelId] ?? false : false
  );
  const loadMore = useChatStore((state) => state.messagesActions.loadMore);
  const { push } = useNotifications();

  const grouped = useMemo(() => {
    return messages;
  }, [messages]);

  if (!currentChannelId) {
    return (
      <div className="flex flex-1 items-center justify-center text-sm text-muted">
        请选择一个频道开始聊天
      </div>
    );
  }

  return (
    <div className="relative flex-1 overflow-hidden">
      <div className="flex h-full flex-col overflow-y-auto px-8 py-6">
        {nextCursor && currentChannelId && (
          <button
            onClick={() =>
              loadMore(currentChannelId).catch((error) =>
                push((error as Error).message ?? '加载消息失败', 'error')
              )
            }
            disabled={loading}
            className="mx-auto mb-6 rounded-full border border-accent/20 px-4 py-1.5 text-xs text-accent transition hover:border-accent hover:bg-accent/10 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading ? '加载中...' : '加载更多'}
          </button>
        )}

        {grouped.length === 0 ? (
          <div className="mt-20 text-center text-sm text-muted">暂无消息</div>
        ) : (
          <div className="flex flex-col gap-4">
            {grouped.map((message) => (
              <MessageBubble key={message.id} message={message} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
