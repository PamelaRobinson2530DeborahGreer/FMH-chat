import type { MessageAckStatus } from './index';

/**
 * Socket.IO 事件类型和接口定义
 * 遵循 action:resource 命名规范
 */

/**
 * Socket.IO 客户端到服务器事件
 */
export interface IClientToServerEvents {
  // 消息事件
  'message:send': (
    data: IMessageSendPayload,
    callback: (response: ISocketResponse<IMessageSendResponse>) => void
  ) => void;
  'message:read': (data: IMessageReadPayload) => void;
  'message:edit': (data: IMessageEditPayload) => void;
  'message:delete': (data: IMessageDeletePayload) => void;

  // 频道事件
  'channel:join': (
    data: IChannelJoinPayload,
    callback: (response: ISocketResponse) => void
  ) => void;
  'channel:leave': (data: IChannelLeavePayload) => void;

  // 输入提示事件
  'typing:start': (data: ITypingPayload) => void;
  'typing:stop': (data: ITypingPayload) => void;

  // 在线状态事件
  'status:update': (data: IStatusUpdatePayload) => void;
}

/**
 * Socket.IO 服务器到客户端事件
 */
export interface IServerToClientEvents {
  // 消息事件
  'message:new': (data: IMessageNewPayload) => void;
  'message:updated': (data: IMessageUpdatedPayload) => void;
  'message:deleted': (data: IMessageDeletedPayload) => void;
  'message:read': (data: IMessageReadBroadcast) => void;

  // 频道事件
  'channel:member:joined': (data: IChannelMemberPayload) => void;
  'channel:member:left': (data: IChannelMemberPayload) => void;
  'channel:updated': (data: IChannelUpdatedPayload) => void;

  // 输入提示事件
  'typing:start': (data: ITypingBroadcast) => void;
  'typing:stop': (data: ITypingBroadcast) => void;

  // 在线状态事件
  'user:online': (data: IUserStatusPayload) => void;
  'user:offline': (data: IUserStatusPayload) => void;
  'user:away': (data: IUserStatusPayload) => void;

  // 未读计数事件
  'unread:update': (data: IUnreadUpdatePayload) => void;

  // 系统事件
  error: (data: ISocketError) => void;
}

/**
 * Socket.IO 服务器间事件（用于跨实例通信）
 */
export interface IInterServerEvents {
  ping: () => void;
}

/**
 * Socket 数据（附加到 socket.data）
 */
export interface ISocketData {
  userId: string;
  username: string;
  avatar?: string;
  joinedChannels: Set<string>; // 用户已加入的频道 ID
}

// ==================== 消息相关 ====================

/**
 * 发送消息载荷
 */
export interface IMessageSendPayload {
  channelId: string;
  content: string;
  text?: string;
  type?: 'text' | 'image' | 'file' | 'audio' | 'video';
  metadata?: {
    clientId?: string; // 客户端消息 ID，用于去重
    replyTo?: string; // 回复的消息 ID
    mentions?: string[]; // @提及的用户 ID
    platform?: 'web' | 'mobile' | 'desktop';
    ackStatus?: MessageAckStatus;
  };
}

/**
 * 发送消息响应
 */
export interface IMessageSendResponse {
  messageId: string;
  timestamp: Date;
  channelId: string;
  message: {
    id: string;
    channelId: string;
    authorId: string;
    authorName: string;
    authorAvatar?: string;
    text: string;
    createdAt: string;
    metadata?: {
      replyTo?: string;
      mentions?: string[];
    };
  };
}

/**
 * 新消息载荷（广播给频道成员）
 */
export interface IMessageNewPayload {
  messageId: string;
  channelId: string;
  userId: string;
  username: string;
  avatar?: string;
  content: string;
  type: string;
  timestamp: Date;
  metadata?: {
    replyTo?: string;
    mentions?: string[];
  };
}

/**
 * 消息已读载荷
 */
export interface IMessageReadPayload {
  channelId: string;
  messageId: string; // 读到的最新消息 ID
}

/**
 * 消息已读广播
 */
export interface IMessageReadBroadcast {
  channelId: string;
  userId: string;
  messageId: string;
  timestamp: Date;
}

/**
 * 消息编辑载荷
 */
export interface IMessageEditPayload {
  messageId: string;
  channelId: string;
  content: string;
}

/**
 * 消息编辑广播
 */
export interface IMessageUpdatedPayload {
  messageId: string;
  channelId: string;
  content: string;
  editedAt: Date;
}

/**
 * 消息删除载荷
 */
export interface IMessageDeletePayload {
  messageId: string;
  channelId: string;
}

/**
 * 消息删除广播
 */
export interface IMessageDeletedPayload {
  messageId: string;
  channelId: string;
  deletedAt: Date;
}

// ==================== 频道相关 ====================

/**
 * 加入频道载荷
 */
export interface IChannelJoinPayload {
  channelId: string;
}

/**
 * 离开频道载荷
 */
export interface IChannelLeavePayload {
  channelId: string;
}

/**
 * 频道成员变更载荷
 */
export interface IChannelMemberPayload {
  channelId: string;
  userId: string;
  username: string;
  timestamp: Date;
}

/**
 * 频道更新载荷
 */
export interface IChannelUpdatedPayload {
  channelId: string;
  updates: {
    name?: string;
    description?: string;
  };
  updatedAt: Date;
}

// ==================== 输入提示相关 ====================

/**
 * 输入提示载荷
 */
export interface ITypingPayload {
  channelId: string;
}

/**
 * 输入提示广播
 */
export interface ITypingBroadcast {
  channelId: string;
  userId: string;
  username: string;
}

// ==================== 在线状态相关 ====================

/**
 * 状态更新载荷
 */
export interface IStatusUpdatePayload {
  status: 'online' | 'away' | 'offline';
}

/**
 * 用户状态载荷
 */
export interface IUserStatusPayload {
  userId: string;
  username: string;
  status: 'online' | 'away' | 'offline';
  timestamp: Date;
}

// ==================== 未读计数相关 ====================

/**
 * 未读计数更新载荷
 */
export interface IUnreadUpdatePayload {
  channelId: string;
  unreadCount: number;
}

// ==================== 通用响应 ====================

/**
 * Socket 响应
 */
export interface ISocketResponse<T = void> {
  success: boolean;
  data?: T;
  error?: ISocketError;
}

/**
 * Socket 错误
 */
export interface ISocketError {
  code: string;
  message: string;
  details?: unknown;
}

// ==================== 事件名称常量 ====================

/**
 * 客户端到服务器事件名称
 */
export const ClientEvents = {
  MESSAGE_SEND: 'message:send',
  MESSAGE_READ: 'message:read',
  MESSAGE_EDIT: 'message:edit',
  MESSAGE_DELETE: 'message:delete',
  CHANNEL_JOIN: 'channel:join',
  CHANNEL_LEAVE: 'channel:leave',
  TYPING_START: 'typing:start',
  TYPING_STOP: 'typing:stop',
  STATUS_UPDATE: 'status:update',
} as const;

/**
 * 服务器到客户端事件名称
 */
export const ServerEvents = {
  MESSAGE_NEW: 'message:new',
  MESSAGE_UPDATED: 'message:updated',
  MESSAGE_DELETED: 'message:deleted',
  MESSAGE_READ: 'message:read',
  CHANNEL_MEMBER_JOINED: 'channel:member:joined',
  CHANNEL_MEMBER_LEFT: 'channel:member:left',
  CHANNEL_UPDATED: 'channel:updated',
  TYPING_START: 'typing:start',
  TYPING_STOP: 'typing:stop',
  USER_ONLINE: 'user:online',
  USER_OFFLINE: 'user:offline',
  USER_AWAY: 'user:away',
  UNREAD_UPDATE: 'unread:update',
  ERROR: 'error',
} as const;
