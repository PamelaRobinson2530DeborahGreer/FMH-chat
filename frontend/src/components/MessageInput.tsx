import { Loader2, SendHorizontal } from 'lucide-react';
import React, { useCallback, useRef, useState } from 'react';

import { useChatStore } from '@/store/chatStore';
import { useNotifications } from '@/ui/NotificationProvider';

export const MessageInput: React.FC = () => {
  const currentChannelId = useChatStore((state) => state.currentChannelId);
  const sendMessage = useChatStore((state) => state.messagesActions.send);
  const { push } = useNotifications();
  const [value, setValue] = useState('');
  const [pending, setPending] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const handleSend = useCallback(async () => {
    if (!currentChannelId || !value.trim()) return;
    setPending(true);
    try {
      await sendMessage(currentChannelId, value.trim());
      setValue('');
      textareaRef.current?.focus();
    } catch (error) {
      push((error as Error).message ?? '发送失败', 'error');
    } finally {
      setPending(false);
    }
  }, [currentChannelId, value, sendMessage, push]);

  const handleKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void handleSend();
    }
  };

  return (
    <div className="border-t border-white/70 bg-panel px-8 py-4">
      <div className="flex items-end gap-3 rounded-3xl bg-white px-4 py-3 shadow-soft">
        <textarea
          ref={textareaRef}
          value={value}
          disabled={!currentChannelId || pending}
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={currentChannelId ? '输入消息...' : '请选择一个频道'}
          rows={1}
          className="max-h-32 w-full resize-none bg-transparent text-sm text-text focus:outline-none"
        />
        <button
          onClick={() => void handleSend()}
          disabled={pending || !currentChannelId || !value.trim()}
          className="flex h-10 w-10 items-center justify-center rounded-full bg-accent text-white transition hover:bg-accent/90 disabled:cursor-not-allowed disabled:bg-accent/40"
        >
          {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <SendHorizontal size={18} />}
        </button>
      </div>
    </div>
  );
};
