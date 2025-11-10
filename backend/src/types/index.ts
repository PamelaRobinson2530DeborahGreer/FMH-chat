/**
 * 全局类型定义
 */

import { Request } from 'express';
import { Types } from 'mongoose';

/**
 * 用户状态枚举
 */
export enum UserStatus {
  ONLINE = 'online',
  OFFLINE = 'offline',
  AWAY = 'away',
}

/**
 * 频道类型枚举
 */
export enum ChannelType {
  PUBLIC = 'public',
  PRIVATE = 'private',
  DM = 'dm', // 私聊
}

/**
 * 频道成员角色枚举
 */
export enum ChannelRole {
  OWNER = 'owner',
  ADMIN = 'admin',
  MODERATOR = 'moderator', // 版主：可删除消息、禁言，但不能管理成员
  MEMBER = 'member',
}

/**
 * 消息类型枚举
 */
export enum MessageType {
  TEXT = 'text',
  SYSTEM = 'system',
  JOIN = 'join',
  LEAVE = 'leave',
}

/**
 * 消息 ACK 状态枚举
 */
export enum MessageAckStatus {
  PENDING = 'pending',
  SENT = 'sent',
  DELIVERED = 'delivered',
}

/**
 * 用户接口
 */
export interface IUser {
  _id: Types.ObjectId;
  username: string;
  email: string;
  passwordHash: string;
  avatar?: string;
  status: UserStatus;
  lastSeen: Date;
  createdAt: Date;
  updatedAt: Date;
  // Web3 预留字段
  walletAddress?: string;
  ensName?: string;
  nftAvatar?: string;
}

/**
 * 频道成员接口
 */
export interface IChannelMember {
  userId: Types.ObjectId;
  role: ChannelRole;
  joinedAt: Date;
  lastReadMessageId?: Types.ObjectId;
  unreadCount: number;
}

/**
 * 频道接口
 */
export interface IChannel {
  _id: Types.ObjectId;
  name: string;
  description?: string;
  type: ChannelType;
  visibility: ChannelType;
  tags?: string[];
  invitesEnabled?: boolean;
  members: IChannelMember[];
  createdBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
  messageCount: number;
  memberCount: number;
}

/**
 * 消息元数据接口
 */
export interface IMessageMetadata {
  clientId: string;
  platform?: 'web' | 'mobile' | 'desktop';
  ackStatus?: MessageAckStatus;
}

/**
 * 消息接口
 */
export interface IMessage {
  _id: Types.ObjectId;
  channelId: Types.ObjectId;
  userId: Types.ObjectId;
  content: string;
  type: MessageType;
  timestamp: Date;
  editedAt?: Date;
  deleted: boolean;
  pinned: boolean;
  pinnedBy?: Types.ObjectId;
  pinnedAt?: Date;
  metadata: IMessageMetadata;
}

/**
 * JWT Payload 接口
 */
export interface IJWTPayload {
  userId: string;
  email: string;
  username: string;
  iat?: number;
  exp?: number;
}

/**
 * 认证后的 Request 接口
 */
export interface IAuthRequest extends Request {
  user?: IJWTPayload;
}

type ResponseMeta = Record<string, unknown> & {
  page?: number;
  limit?: number;
  total?: number;
};

/**
 * API 响应接口
 */
export interface IApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
    details?: unknown;
  };
  meta?: ResponseMeta;
}

/**
 * 分页查询参数接口
 */
export interface IPaginationQuery {
  page?: number;
  limit?: number;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
}

/**
 * Socket.IO 用户数据接口
 */
export interface ISocketUser {
  _id: string;
  username: string;
  email: string;
  avatar?: string;
}

/**
 * Socket.IO 客户端 → 服务器事件
 */
export interface SocketMessageNewEvent {
  channelId: string;
  content: string;
  clientId: string;
}

export interface SocketTypingStartEvent {
  channelId: string;
}

export interface SocketTypingStopEvent {
  channelId: string;
}

export interface SocketChannelJoinEvent {
  channelId: string;
}

export interface SocketChannelLeaveEvent {
  channelId: string;
}

/**
 * Socket.IO 服务器 → 客户端事件
 */
export interface SocketMessageNewBroadcast {
  _id: string;
  channelId: string;
  userId: string;
  content: string;
  type: MessageType;
  timestamp: string;
  user: {
    _id: string;
    username: string;
    avatar?: string;
  };
}

export interface SocketMessageAck {
  success: boolean;
  messageId?: string;
  timestamp?: string;
  error?: string;
}

export interface SocketPresenceUpdate {
  userId: string;
  status: UserStatus;
  lastSeen?: string;
}

export interface SocketTypingUpdate {
  channelId: string;
  userId: string;
  username: string;
  isTyping: boolean;
}

/**
 * 错误代码枚举
 */
export enum ErrorCode {
  // 认证错误 (1xxx)
  UNAUTHORIZED = 'AUTH_1001',
  INVALID_TOKEN = 'AUTH_1002',
  TOKEN_EXPIRED = 'AUTH_1003',
  INVALID_CREDENTIALS = 'AUTH_1004',
  USER_NOT_FOUND = 'AUTH_1005',
  EMAIL_ALREADY_EXISTS = 'AUTH_1006',
  USERNAME_ALREADY_EXISTS = 'AUTH_1007',

  // 权限错误 (2xxx)
  FORBIDDEN = 'PERM_2001',
  NOT_CHANNEL_MEMBER = 'PERM_2002',
  INSUFFICIENT_PERMISSIONS = 'PERM_2003',

  // 验证错误 (3xxx)
  VALIDATION_ERROR = 'VAL_3001',
  INVALID_INPUT = 'VAL_3002',
  MISSING_REQUIRED_FIELD = 'VAL_3003',

  // 资源错误 (4xxx)
  RESOURCE_NOT_FOUND = 'RES_4001',
  CHANNEL_NOT_FOUND = 'RES_4002',
  MESSAGE_NOT_FOUND = 'RES_4003',

  // 业务逻辑错误 (5xxx)
  RATE_LIMIT_EXCEEDED = 'BIZ_5001',
  MESSAGE_TOO_LONG = 'BIZ_5002',
  CHANNEL_FULL = 'BIZ_5003',

  // 服务器错误 (9xxx)
  INTERNAL_ERROR = 'SRV_9001',
  DATABASE_ERROR = 'SRV_9002',
  REDIS_ERROR = 'SRV_9003',
}

/**
 * 自定义错误类
 */
export class AppError extends Error {
  constructor(
    public code: ErrorCode,
    public message: string,
    public statusCode: number = 500,
    public details?: unknown
  ) {
    super(message);
    this.name = 'AppError';
    Error.captureStackTrace(this, this.constructor);
  }
}
