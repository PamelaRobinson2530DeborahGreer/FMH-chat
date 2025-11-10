import {
  acceptInvite as acceptInviteApi,
  createChannel as createChannelApi,
  discoverChannels as discoverChannelsApi,
  getMessages,
  joinChannel as joinChannelApi,
  listChannels,
  login as loginApi,
  me
} from '@/api';
import {
  clearStoredTokens,
  setAuthToken,
  setRefreshToken,
  subscribeAuthToken
} from '@/api/http';
import { env } from '@/lib/env';
import { Channel, Message, User } from '@/types';
import { io, Socket } from 'socket.io-client';
import { create } from 'zustand';

type PresenceMap = Record<string, string[]>;

type LoadingMessagesMap = Record<string, boolean>;

type UnknownRecord = Record<string, unknown>;

type SocketAck<T = unknown> = {
  success?: boolean;
  error?: { message?: string } | string;
  data?: T;
};

const asString = (value: unknown, fallback = ''): string =>
  typeof value === 'string' ? value : fallback;

const normalizeMessage = (input: UnknownRecord): Message => {
  const userRef = (input.user ?? input.userId ?? {}) as UnknownRecord;
  const id = asString(input.id) || asString(input._id) || crypto.randomUUID();
  const channelId =
    asString(input.channelId) ||
    asString((input.channel as UnknownRecord | undefined)?.id) ||
    asString((input.channel as UnknownRecord | undefined)?._id);
  const authorId =
    asString(input.authorId) ||
    asString(input.userId) ||
    asString(userRef._id) ||
    '';
  const authorName =
    asString(input.authorName) ||
    asString(input.userName) ||
    asString(userRef.username) ||
    asString(userRef.name);
  const authorAvatar =
    asString(input.authorAvatar) ||
    asString(input.avatar) ||
    asString(userRef.avatar);

  return {
    id,
    channelId,
    authorId,
    authorName,
    authorAvatar,
    text: asString(input.text) || asString(input.content),
    createdAt:
      asString(input.createdAt) ||
      asString(input.timestamp) ||
      new Date().toISOString(),
  };
};

type ChatState = {
  token: string | null;
  user: User | null;
  channels: Channel[];
  discoverResults: Channel[];
  currentChannelId: string | null;
  messages: Record<string, Message[]>;
  nextCursorByChannel: Record<string, string | null | undefined>;
  presenceByChannel: PresenceMap;
  socket: Socket | null;
  loadingUser: boolean;
  loadingChannels: boolean;
  loadingDiscover: boolean;
  loadingMessages: LoadingMessagesMap;
  connectSocket: () => void;
  disconnectSocket: () => void;
  auth: {
    bootstrap: () => Promise<void>;
    login: (email: string, password: string) => Promise<void>;
    logout: () => void;
  };
  channelsActions: {
    load: () => Promise<void>;
    select: (id: string) => void;
    updateUnread: (id: string, unread: number) => void;
    create: (payload: { name: string; description?: string }) => Promise<void>;
    upsert: (channel: Channel) => void;
    remove: (id: string) => void;
    discover: (filters?: { query?: string; tag?: string }) => Promise<void>;
    join: (id: string) => Promise<void>;
    acceptInvite: (token: string) => Promise<void>;
  };
  messagesActions: {
    loadMore: (channelId: string) => Promise<void>;
    receive: (message: Message) => void;
    send: (channelId: string, text: string) => Promise<void>;
  };
  presenceActions: {
    update: (channelId: string, users: string[]) => void;
  };
};

const messageRequests = new Map<string, AbortController>();
const joinedChannels = new Set<string>();

const tokenKey = env.tokenStorageKey;
const refreshTokenKey = env.refreshTokenStorageKey;

export const useChatStore = create<ChatState>((set, get) => {
  subscribeAuthToken((token) => set({ token }));

  const waitForConnectedSocket = async (): Promise<Socket> => {
    let socket = get().socket;
    if (!socket) {
      get().connectSocket();
      socket = get().socket;
    }
    if (!socket) {
      throw new Error('SOCKET_NOT_INITIALIZED');
    }
    if (socket.connected) return socket;

    await new Promise<void>((resolve, reject) => {
      const handleConnect = () => {
        cleanup();
        resolve();
      };
      const handleError = (error: Error) => {
        cleanup();
        reject(error);
      };
      const cleanup = () => {
        socket?.off('connect', handleConnect);
        socket?.off('connect_error', handleError);
      };
      socket.once('connect', handleConnect);
      socket.once('connect_error', handleError);
    });

    return socket;
  };

  const ensureJoined = async (channelId: string) => {
    if (!channelId) throw new Error('未选择频道');
    if (joinedChannels.has(channelId)) return;

    const socket = await waitForConnectedSocket();

    const ack = await new Promise<SocketAck>((resolve) => {
      socket.emit('channel:join', { channelId }, (response: SocketAck) => resolve(response));
    });

    console.log('[ensure-join-ack]', { channelId, ack });
    if (!ack || ack.success !== true) {
      const message =
        typeof ack?.error === 'string'
          ? ack.error
          : ack?.error?.message || JSON.stringify(ack?.error) || 'JOIN_FAILED';
      throw new Error(message);
    }
    joinedChannels.add(channelId);
  };

  return {
    token: null,
    user: null,
    channels: [],
    discoverResults: [],
    currentChannelId: null,
    messages: {},
    nextCursorByChannel: {},
    presenceByChannel: {},
    socket: null,
    loadingUser: false,
    loadingChannels: false,
    loadingDiscover: false,
    loadingMessages: {},
    connectSocket: () => {
      const { socket } = get();
      if (socket) return;

      const latestToken = localStorage.getItem(tokenKey);
      if (!latestToken) return;

      const instance = io(env.apiBase, {
        path: env.socketPath,
        transports: ['websocket'],
        auth: { token: latestToken }
      });

      instance.on('message:new', (message: Message) => {
        get().messagesActions.receive(message);
      });

      instance.on('channel:unread', (event: { channelId: string; unread: number }) => {
        // TODO: adjust payload if backend differs
        get().channelsActions.updateUnread(event.channelId, event.unread);
      });

      instance.on('presence:update', (event: { channelId: string; users: string[] }) => {
        // TODO: align with backend presence payload shape
        get().presenceActions.update(event.channelId, event.users);
      });

      set({ socket: instance, token: latestToken });
    },
    disconnectSocket: () => {
      const { socket } = get();
      if (socket) {
        socket.removeAllListeners();
        socket.disconnect();
      }
      set({ socket: null });
    },
    auth: {
      bootstrap: async () => {
        const storedToken = localStorage.getItem(tokenKey);
        const storedRefresh = localStorage.getItem(refreshTokenKey);
        if (storedRefresh) {
          setRefreshToken(storedRefresh);
        }
        if (!storedToken) return;
        set({ token: storedToken, loadingUser: true });
        setAuthToken(storedToken);
        try {
          const user = await me();
          set({ user });
          get().connectSocket();
          await get().channelsActions.load();
        } catch (error) {
          if (
            typeof error === 'object' &&
            error !== null &&
            'unauthorized' in error &&
            (error as { unauthorized?: boolean }).unauthorized
          ) {
            get().auth.logout();
          }
        } finally {
          set({ loadingUser: false });
        }
      },
      login: async (email, password) => {
        set({ loadingUser: true });
        try {
          const { accessToken, refreshToken } = await loginApi(email, password);
          setAuthToken(accessToken);
          setRefreshToken(refreshToken);
          set({ token: accessToken });
          const user = await me();
          set({ user });
          get().connectSocket();
          await get().channelsActions.load();
        } finally {
          set({ loadingUser: false });
        }
      },
      logout: () => {
        clearStoredTokens();
        get().disconnectSocket();
        joinedChannels.clear();
        set({
          token: null,
          user: null,
          channels: [],
          currentChannelId: null,
          messages: {},
          nextCursorByChannel: {},
          presenceByChannel: {},
          loadingMessages: {}
        });
      }
    },
    channelsActions: {
      load: async () => {
        set({ loadingChannels: true });
        try {
          const channels = await listChannels();
          set({ channels });
        if (channels.length > 0) {
          get().channelsActions.select(channels[0].id);
        }
      } finally {
        set({ loadingChannels: false });
      }
    },
    select: (id: string) => {
      const previous = get().currentChannelId;
      if (previous && messageRequests.has(previous)) {
        messageRequests.get(previous)?.abort();
        messageRequests.delete(previous);
      }

      set((state) => ({
        currentChannelId: id,
        channels: state.channels.map((channel) =>
          channel.id === id ? { ...channel, unreadCount: 0 } : channel
        )
      }));

      void ensureJoined(id).catch((error) => {
        console.error('[channel:join-fail]', error);
      });

      if (!get().messages[id]) {
        void get().messagesActions.loadMore(id);
      }
    },
    updateUnread: (id: string, unread: number) => {
      set((state) => ({
        channels: state.channels.map((channel) =>
          channel.id === id ? { ...channel, unreadCount: unread } : channel
        )
      }));
    },
    create: async ({ name, description }) => {
      const channel = await createChannelApi({ name, description });
      set((state) => ({
        channels: [channel, ...state.channels],
        messages: { ...state.messages, [channel.id]: [] },
        nextCursorByChannel: { ...state.nextCursorByChannel, [channel.id]: null }
      }));
      get().channelsActions.select(channel.id);
    },
    upsert: (channel) => {
      set((state) => {
        const exists = state.channels.some((item) => item.id === channel.id);
        const updatedChannels = exists
          ? state.channels.map((item) => (item.id === channel.id ? { ...item, ...channel } : item))
          : [channel, ...state.channels];
        return {
          channels: updatedChannels
        };
      });
    },
    remove: (id: string) => {
      if (messageRequests.has(id)) {
        messageRequests.get(id)?.abort();
        messageRequests.delete(id);
      }
      set((state) => {
        const filtered = state.channels.filter((channel) => channel.id !== id);
        const nextId = state.currentChannelId === id ? filtered[0]?.id ?? null : state.currentChannelId;
        const nextMessages = { ...state.messages };
        delete nextMessages[id];
        const nextCursor = { ...state.nextCursorByChannel };
        delete nextCursor[id];
        const nextPresence = { ...state.presenceByChannel };
        delete nextPresence[id];
        return {
          channels: filtered,
          currentChannelId: nextId,
          messages: nextMessages,
          nextCursorByChannel: nextCursor,
          presenceByChannel: nextPresence
        };
      });
      const nextChannelId = get().currentChannelId;
      if (nextChannelId && !get().messages[nextChannelId]) {
        void get().messagesActions.loadMore(nextChannelId);
      }
    },
    discover: async (filters = {}) => {
      set({ loadingDiscover: true });
      try {
        const result = await discoverChannelsApi(filters);
        set((state) => {
          const joinedIds = new Set(state.channels.map((channel) => channel.id));
          return {
            discoverResults: result.map((channel) => ({
              ...channel,
              joined: joinedIds.has(channel.id) || channel.joined
            }))
          };
        });
      } finally {
        set({ loadingDiscover: false });
      }
    },
    join: async (id: string) => {
      const channel = await joinChannelApi(id);
      get().channelsActions.upsert({ ...channel, joined: true });
      get().channelsActions.select(channel.id);
      await ensureJoined(channel.id);
    },
    acceptInvite: async (token: string) => {
      const channel = await acceptInviteApi(token);
      get().channelsActions.upsert({ ...channel, joined: true });
      get().channelsActions.select(channel.id);
      await ensureJoined(channel.id);
    }
  },
  messagesActions: {
    loadMore: async (channelId: string) => {
      const { loadingMessages, nextCursorByChannel } = get();
      if (loadingMessages[channelId]) return;

      const cursor = nextCursorByChannel[channelId];
      if (cursor === null) return;

      const controller = new AbortController();
      messageRequests.set(channelId, controller);

      set((state) => ({
        loadingMessages: { ...state.loadingMessages, [channelId]: true }
      }));

      try {
        const { items, nextCursor } = await getMessages(
          channelId,
          cursor ?? undefined,
          controller.signal
        );
        set((state) => {
          const existing = state.messages[channelId] ?? [];
          const mergedMap = new Map(existing.map((msg) => [msg.id, msg]));
          items.map(normalizeMessage).forEach((msg) => mergedMap.set(msg.id, msg));
          const merged = Array.from(mergedMap.values()).sort((a, b) =>
            a.createdAt.localeCompare(b.createdAt)
          );
          return {
            messages: { ...state.messages, [channelId]: merged },
            nextCursorByChannel: {
              ...state.nextCursorByChannel,
              [channelId]: nextCursor ?? null
            }
          };
        });
      } catch (error) {
        if (!(error instanceof Error) || error.name !== 'AbortError') {
          throw error;
        }
      } finally {
        messageRequests.delete(channelId);
        set((state) => ({
          loadingMessages: { ...state.loadingMessages, [channelId]: false }
        }));
      }
    },
    receive: (incoming: Message) => {
      const message = normalizeMessage(incoming);
      set((state) => {
        const existing = state.messages[message.channelId] ?? [];
        if (existing.some((item) => item.id === message.id)) {
          return state;
        }
        const updatedMessages = {
          ...state.messages,
          [message.channelId]: [...existing, message].sort((a, b) =>
            a.createdAt.localeCompare(b.createdAt)
          )
        };

        const isActive = state.currentChannelId === message.channelId;
        const updatedChannels = state.channels.map((channel) =>
          channel.id === message.channelId
            ? {
                ...channel,
                unreadCount: isActive ? 0 : (channel.unreadCount ?? 0) + 1,
                lastMessageAt: message.createdAt
              }
            : channel
        );

        return {
          messages: updatedMessages,
          channels: updatedChannels
        };
      });
    },
    send: async (channelId: string, text: string) => {
      const socket = get().socket;
      const trimmed = text.trim();
      if (!socket || !socket.connected) {
        throw new Error('未连接到服务器');
      }
      if (!channelId) {
        throw new Error('未选择频道');
      }
      if (!trimmed) {
        throw new Error('消息不能为空');
      }

      await ensureJoined(channelId);

      const payload = { channelId, text: trimmed, content: trimmed };
      console.log('[send-call]', payload);

      await new Promise<void>((resolve, reject) => {
        socket
          .timeout(5000)
          .emit('message:send', payload, (err: Error | null, ack: SocketAck<{ message?: Message }>) => {
            console.log('[send-ack]', { err, ack });
            if (err) {
              reject(new Error('ACK_TIMEOUT'));
              return;
            }
            if (!ack || ack.success !== true) {
              const message =
                typeof ack?.error === 'string'
                  ? ack.error
                  : ack?.error?.message || JSON.stringify(ack?.error) || '发送失败';
              reject(new Error(message));
              return;
            }
            if (ack.data?.message) {
              get().messagesActions.receive(ack.data.message);
            }
            resolve();
          });
      });
    }
  },
  presenceActions: {
    update: (channelId: string, users: string[]) =>
      set((state) => ({
        presenceByChannel: { ...state.presenceByChannel, [channelId]: users }
      }))
  }
  };
});

// 调试暴露（本地开发用，别带到生产）
if (import.meta.env.MODE !== 'production') {
  const globalWindow = window as typeof window & {
    useChatStore?: typeof useChatStore;
    __store__?: ChatState;
  };
  globalWindow.useChatStore = useChatStore;
  globalWindow.__store__ = useChatStore.getState();
  useChatStore.subscribe((state) => {
    globalWindow.__store__ = state;
  });
}
