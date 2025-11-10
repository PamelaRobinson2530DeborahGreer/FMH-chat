import React, { useEffect, useRef } from 'react';

import { Sidebar } from '@/components/Sidebar';
import { ChatPane } from '@/components/ChatPane';
import { useSocketConnection } from '@/hooks/useSocketConnection';
import { LoginPage } from '@/pages/LoginPage';
import { useChatStore } from '@/store/chatStore';

const App: React.FC = () => {
  const user = useChatStore((state) => state.user);
  const loadingUser = useChatStore((state) => state.loadingUser);
  const bootstrap = useChatStore((state) => state.auth.bootstrap);
  const isBootstrapped = useRef(false);

  useSocketConnection();

  useEffect(() => {
    if (isBootstrapped.current) return;
    isBootstrapped.current = true;
    void bootstrap();
  }, [bootstrap]);

  if (!user) {
    if (loadingUser) {
      return (
        <div className="flex min-h-screen items-center justify-center text-muted">
          正在恢复会话...
        </div>
      );
    }
    return <LoginPage />;
  }

  return (
    <div className="flex min-h-screen items-stretch justify-center bg-bg p-6">
      <div className="flex h-[90vh] w-full max-w-6xl rounded-[32px] bg-transparent">
        <Sidebar />
        <ChatPane />
      </div>
    </div>
  );
};

export default App;
