import { useEffect } from 'react';

import { useChatStore } from '@/store/chatStore';
import { useNotifications } from '@/ui/NotificationProvider';

export const useSocketConnection = () => {
  const token = useChatStore((state) => state.token);
  const socket = useChatStore((state) => state.socket);
  const connect = useChatStore((state) => state.connectSocket);
  const disconnect = useChatStore((state) => state.disconnectSocket);
  const { push } = useNotifications();

  useEffect(() => {
    if (token) {
      connect();
    } else {
      disconnect();
    }

    return () => {
      disconnect();
    };
  }, [token, connect, disconnect]);

  useEffect(() => {
    if (!socket) return;

    const handleError = (error: Error) => {
      push(error.message || '实时连接异常', 'error');
    };

    socket.on('connect_error', handleError);
    socket.on('error', handleError);

    return () => {
      socket.off('connect_error', handleError);
      socket.off('error', handleError);
    };
  }, [socket, push]);
};
