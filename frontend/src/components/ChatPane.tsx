import React from 'react';

import { ChatHeader } from './ChatHeader';
import { ChatWindow } from './ChatWindow';
import { MessageInput } from './MessageInput';

export const ChatPane: React.FC = () => {
  return (
    <section className="flex h-full flex-1 flex-col rounded-l-[32px] bg-panel shadow-soft">
      <ChatHeader />
      <ChatWindow />
      <MessageInput />
    </section>
  );
};
