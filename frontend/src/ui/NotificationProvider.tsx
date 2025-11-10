/* eslint-disable react-refresh/only-export-components */
import { LucideX } from 'lucide-react';
import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';

type Notification = {
  id: string;
  message: string;
  type?: 'error' | 'info';
};

type NotificationContextValue = {
  push: (message: string, type?: 'error' | 'info') => void;
};

const NotificationContext = createContext<NotificationContextValue | undefined>(undefined);

export const NotificationProvider: React.FC<React.PropsWithChildren> = ({ children }) => {
  const [items, setItems] = useState<Notification[]>([]);

  const push = useCallback((message: string, type: 'error' | 'info' = 'error') => {
    setItems((prev) => [...prev, { id: crypto.randomUUID(), message, type }]);
  }, []);

  const remove = useCallback((id: string) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const value = useMemo(() => ({ push }), [push]);

  return (
    <NotificationContext.Provider value={value}>
      {children}
      <div className="fixed right-6 top-6 z-50 flex flex-col gap-3">
        {items.map((item) => (
          <div
            key={item.id}
            className="flex items-start gap-3 rounded-lg bg-panel px-4 py-3 shadow-soft ring-1 ring-black/5"
          >
            <div
              className={`text-sm ${
                item.type === 'error' ? 'text-red-500' : 'text-accent'
              }`}
            >
              {item.message}
            </div>
            <button
              aria-label="关闭提示"
              onClick={() => remove(item.id)}
              className="mt-0.5 text-muted transition hover:text-text"
            >
              <LucideX size={16} />
            </button>
          </div>
        ))}
      </div>
    </NotificationContext.Provider>
  );
};

export const useNotifications = () => {
  const ctx = useContext(NotificationContext);
  if (!ctx) throw new Error('useNotifications must be used within NotificationProvider');
  return ctx;
};
