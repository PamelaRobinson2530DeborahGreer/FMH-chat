/**
 * Socket.IO 事件处理器服务
 * 处理所有 Socket.IO 业务事件
 */

import { Socket } from 'socket.io';
import { randomUUID } from 'crypto';
import {
  IClientToServerEvents,
  IServerToClientEvents,
  IInterServerEvents,
  ISocketData,
  IMessageSendPayload,
  IMessageReadPayload,
  IMessageEditPayload,
  IMessageDeletePayload,
  IChannelJoinPayload,
  IChannelLeavePayload,
  ITypingPayload,
  IStatusUpdatePayload,
  ISocketResponse,
  ClientEvents,
  ServerEvents,
} from '../../types/socket.types';
import { Types } from 'mongoose';
import logger from '@common/utils/logger';
import { onlineStatusService } from './online-status.service';
import { unreadCacheService } from '@rooms/services/unread-cache.service';
import Channel from '@models/Channel';
import Message from '@models/Message';
import { MessageAckStatus, MessageType } from '../../types';

/**
 * Socket 类型定义
 */
export type TypedSocket = Socket<
  IClientToServerEvents,
  IServerToClientEvents,
  IInterServerEvents,
  ISocketData
>;

/**
 * Socket.IO 事件处理器服务类
 */
class SocketHandlerService {
  /**
   * 注册所有事件处理器
   * @param socket Socket 实例
   */
  registerHandlers(socket: TypedSocket): void {
    const userId = socket.data.userId;
    const username = socket.data.username;

    logger.info('Registering socket handlers', { socketId: socket.id, userId, username });

    // 连接事件
    void this.handleConnection(socket);

    // 消息事件
    socket.on(ClientEvents.MESSAGE_SEND, (data, callback) =>
      this.handleMessageSend(socket, data, callback)
    );
    socket.on(ClientEvents.MESSAGE_READ, (data) => this.handleMessageRead(socket, data));
    socket.on(ClientEvents.MESSAGE_EDIT, (data) => this.handleMessageEdit(socket, data));
    socket.on(ClientEvents.MESSAGE_DELETE, (data) => this.handleMessageDelete(socket, data));

    // 频道事件
    socket.on(ClientEvents.CHANNEL_JOIN, (data, callback) =>
      this.handleChannelJoin(socket, data, callback)
    );
    socket.on(ClientEvents.CHANNEL_LEAVE, (data) => this.handleChannelLeave(socket, data));

    // 输入提示事件
    socket.on(ClientEvents.TYPING_START, (data) => this.handleTypingStart(socket, data));
    socket.on(ClientEvents.TYPING_STOP, (data) => this.handleTypingStop(socket, data));

    // 在线状态事件
    socket.on(ClientEvents.STATUS_UPDATE, (data) => this.handleStatusUpdate(socket, data));

    // 断开连接事件
    socket.on('disconnect', () => {
      void this.handleDisconnect(socket);
    });
  }

  /**
   * 处理连接事件
   */
  private async handleConnection(socket: TypedSocket): Promise<void> {
    const userId = socket.data.userId;
    const username = socket.data.username;

    try {
      // 1. 设置用户在线状态
      await onlineStatusService.setUserOnline(userId, socket.id);

      // 2. 将用户加入个人房间（用于单独推送消息）
      await socket.join(`user:${userId}`);

      // 3. 查询用户的所有频道并自动加入
      const channels = await Channel.find({ 'members.userId': userId }).select('_id').lean();
      const channelIds = channels.map((c) => c._id.toString());

      for (const channelId of channelIds) {
        await socket.join(`channel:${channelId}`);
      }

      socket.data.joinedChannels = new Set<string>(channelIds);

      logger.info('User connected and joined rooms', {
        socketId: socket.id,
        userId,
        username,
        channelCount: channelIds.length,
      });

      // 4. 广播用户上线状态给所有频道成员
      for (const channelId of channelIds) {
        socket.to(`channel:${channelId}`).emit(ServerEvents.USER_ONLINE, {
          userId,
          username,
          status: 'online',
          timestamp: new Date(),
        });
      }
    } catch (error) {
      logger.error('Failed to handle connection', error, { socketId: socket.id, userId });
    }
  }

  /**
   * 处理断开连接事件
   */
  private async handleDisconnect(socket: TypedSocket): Promise<void> {
    const userId = socket.data.userId;
    const username = socket.data.username;

    try {
      // 1. 移除用户在线状态（单个设备）
      await onlineStatusService.setUserOffline(userId, socket.id);

      // 2. 检查用户是否还在其他设备在线
      const isStillOnline = await onlineStatusService.isUserOnline(userId);

      logger.info('User disconnected', {
        socketId: socket.id,
        userId,
        username,
        stillOnline: isStillOnline,
      });

      // 3. 如果用户完全离线，广播离线状态
      if (!isStillOnline) {
        const channelIds = Array.from(socket.data.joinedChannels || []);
        for (const channelId of channelIds) {
          socket.to(`channel:${channelId}`).emit(ServerEvents.USER_OFFLINE, {
            userId,
            username,
            status: 'offline',
            timestamp: new Date(),
          });
        }
      }
    } catch (error) {
      logger.error('Failed to handle disconnect', error, { socketId: socket.id, userId });
    }
  }

  /**
   * 处理发送消息事件
   */
  private async handleMessageSend(
    socket: TypedSocket,
    data: IMessageSendPayload,
    callback: (
      response: ISocketResponse<{ messageId: string; timestamp: Date; channelId: string }>
    ) => void
  ): Promise<void> {
    const userId = socket.data.userId;
    const username = socket.data.username;

    logger.info('[message:send:req]', {
      socketId: socket.id,
      userId,
      channelId: data.channelId,
      hasContent: Boolean(data.content),
      hasText: Boolean(data.text),
    });

    try {
      const content = (data.content ?? data.text ?? '').trim();
      const { channelId, type = 'text', metadata } = data;

      if (!content) {
        callback({
          success: false,
          error: { code: 'INVALID_PAYLOAD', message: 'Message content is required' },
        });
        return;
      }

      // 1. 验证频道成员权限
      const channel = await Channel.findById(channelId);
      if (!channel) {
        callback({
          success: false,
          error: { code: 'CHANNEL_NOT_FOUND', message: 'Channel not found' },
        });
        return;
      }

      if (!channel.isMember(new Types.ObjectId(userId))) {
        callback({
          success: false,
          error: { code: 'NOT_MEMBER', message: 'You are not a member of this channel' },
        });
        return;
      }

      // 2. 创建消息
      const resolvedMetadata = {
        clientId: metadata?.clientId ?? randomUUID(),
        platform: metadata?.platform ?? 'web',
        ackStatus: metadata?.ackStatus ?? MessageAckStatus.PENDING,
      };

      const message = await Message.create({
        channelId,
        userId,
        content,
        type: type as MessageType,
        timestamp: new Date(),
        metadata: resolvedMetadata,
      });

      // 3. 更新频道消息计数
      await Channel.updateOne({ _id: channelId }, { $inc: { messageCount: 1 } });

      // 4. 递增其他成员的未读计数（排除发送者）
      const currentUserId = userId.toString();
      const otherMemberIds = channel.members
        .filter((m) => m.userId.toString() !== currentUserId)
        .map((m) => m.userId.toString());

      await unreadCacheService.batchIncrementUnreadCount(channelId, otherMemberIds, 1);

      logger.info('[message:send:created]', {
        messageId: message._id.toString(),
        channelId,
        userId,
        username,
      });

      const authorAvatar = socket.data.avatar;

      // 5. 广播新消息给频道所有成员
      socket.to(`channel:${channelId}`).emit(ServerEvents.MESSAGE_NEW, {
        messageId: message._id.toString(),
        channelId,
        userId,
        username,
        avatar: authorAvatar,
        content: message.content,
        type: message.type,
        timestamp: message.timestamp,
        metadata: resolvedMetadata,
      });

      // 6. 给发送者回调确认
      callback({
        success: true,
        data: {
          messageId: message._id.toString(),
          timestamp: message.timestamp,
          channelId,
          message: {
            id: message._id.toString(),
            channelId,
            authorId: userId,
            authorName: username,
            authorAvatar,
            text: message.content,
            createdAt: message.timestamp.toISOString(),
            metadata: resolvedMetadata,
          },
        },
      });

      logger.info('[message:send:res]', {
        socketId: socket.id,
        userId,
        channelId,
        messageId: message._id.toString(),
      });

      // 7. 向其他成员推送未读计数更新
      for (const memberId of otherMemberIds) {
        const unreadCount = await unreadCacheService.getUnreadCount(channelId, memberId);
        socket.to(`user:${memberId}`).emit(ServerEvents.UNREAD_UPDATE, {
          channelId,
          unreadCount,
        });
      }
    } catch (error) {
      logger.error('Failed to handle message send', error, { userId, data });
      callback({
        success: false,
        error: {
          code: 'INTERNAL_ERROR',
          message: 'Failed to send message',
          details: error instanceof Error ? error.message : 'Unknown error',
        },
      });
    }
  }

  /**
   * 处理消息已读事件
   */
  private async handleMessageRead(socket: TypedSocket, data: IMessageReadPayload): Promise<void> {
    const userId = socket.data.userId;

    try {
      const { channelId, messageId } = data;

      // 1. 验证频道成员权限
      const channel = await Channel.findById(channelId);
      if (!channel || !channel.isMember(new Types.ObjectId(userId))) {
        return;
      }

      // 2. 更新用户的 lastReadMessageId
      await Channel.updateOne(
        { _id: channelId, 'members.userId': userId },
        { $set: { 'members.$.lastReadMessageId': new Types.ObjectId(messageId) } }
      );

      // 3. 重置未读计数
      await unreadCacheService.resetUnreadCount(channelId, userId);

      logger.debug('Message read', { channelId, userId, messageId });

      // 4. 广播已读状态给频道成员
      socket.to(`channel:${channelId}`).emit(ServerEvents.MESSAGE_READ, {
        channelId,
        userId,
        messageId,
        timestamp: new Date(),
      });

      // 5. 推送未读计数更新给用户自己
      socket.emit(ServerEvents.UNREAD_UPDATE, {
        channelId,
        unreadCount: 0,
      });
    } catch (error) {
      logger.error('Failed to handle message read', error, { userId, data });
    }
  }

  /**
   * 处理消息编辑事件
   */
  private async handleMessageEdit(socket: TypedSocket, data: IMessageEditPayload): Promise<void> {
    const userId = socket.data.userId;

    try {
      const { messageId, channelId, content } = data;

      // 1. 验证消息所有权
      const message = await Message.findById(messageId);
      if (!message || message.userId.toString() !== userId.toString()) {
        socket.emit(ServerEvents.ERROR, {
          code: 'UNAUTHORIZED',
          message: 'You can only edit your own messages',
        });
        return;
      }

      // 2. 更新消息
      message.content = content;
      message.editedAt = new Date();
      await message.save();

      logger.info('Message edited', { messageId, channelId, userId });

      // 3. 广播消息编辑
      socket.to(`channel:${channelId}`).emit(ServerEvents.MESSAGE_UPDATED, {
        messageId,
        channelId,
        content,
        editedAt: message.editedAt,
      });

      // 4. 同时发给编辑者（确保所有设备同步）
      socket.emit(ServerEvents.MESSAGE_UPDATED, {
        messageId,
        channelId,
        content,
        editedAt: message.editedAt,
      });
    } catch (error) {
      logger.error('Failed to handle message edit', error, { userId, data });
      socket.emit(ServerEvents.ERROR, {
        code: 'INTERNAL_ERROR',
        message: 'Failed to edit message',
      });
    }
  }

  /**
   * 处理消息删除事件
   */
  private async handleMessageDelete(
    socket: TypedSocket,
    data: IMessageDeletePayload
  ): Promise<void> {
    const userId = socket.data.userId;

    try {
      const { messageId, channelId } = data;

      // 1. 验证消息所有权或管理员权限
      const message = await Message.findById(messageId);
      const channel = await Channel.findById(channelId);

      if (!message || !channel) {
        socket.emit(ServerEvents.ERROR, {
          code: 'NOT_FOUND',
          message: 'Message or channel not found',
        });
        return;
      }

      const userRole = channel.getMemberRole(new Types.ObjectId(userId));
      const isOwner = message.userId.toString() === userId.toString();
      const isModerator = ['owner', 'admin', 'moderator'].includes(userRole || '');

      if (!isOwner && !isModerator) {
        socket.emit(ServerEvents.ERROR, {
          code: 'UNAUTHORIZED',
          message: 'You can only delete your own messages or have moderator permissions',
        });
        return;
      }

      // 2. 软删除消息
      message.deleted = true;
      await message.save();

      const deletedAt = new Date();

      logger.info('Message deleted', { messageId, channelId, userId, isOwner, isModerator });

      // 3. 广播消息删除
      socket.to(`channel:${channelId}`).emit(ServerEvents.MESSAGE_DELETED, {
        messageId,
        channelId,
        deletedAt,
      });

      // 4. 同时发给删除者
      socket.emit(ServerEvents.MESSAGE_DELETED, {
        messageId,
        channelId,
        deletedAt,
      });
    } catch (error) {
      logger.error('Failed to handle message delete', error, { userId, data });
      socket.emit(ServerEvents.ERROR, {
        code: 'INTERNAL_ERROR',
        message: 'Failed to delete message',
      });
    }
  }

  /**
   * 处理加入频道事件
   */
  private async handleChannelJoin(
    socket: TypedSocket,
    data: IChannelJoinPayload,
    callback: (response: ISocketResponse) => void
  ): Promise<void> {
    const userId = socket.data.userId;
    const username = socket.data.username;

    try {
      const { channelId } = data;

      // 1. 验证频道成员权限
      const channel = await Channel.findById(channelId);
      if (!channel) {
        callback({
          success: false,
          error: { code: 'CHANNEL_NOT_FOUND', message: 'Channel not found' },
        });
        return;
      }

      if (!channel.isMember(new Types.ObjectId(userId))) {
        callback({
          success: false,
          error: { code: 'NOT_MEMBER', message: 'You are not a member of this channel' },
        });
        return;
      }

      // 2. 加入房间
      await socket.join(`channel:${channelId}`);
      socket.data.joinedChannels.add(channelId);

      logger.info('User joined channel', { socketId: socket.id, userId, username, channelId });

      callback({ success: true });

      // 3. 广播成员加入
      socket.to(`channel:${channelId}`).emit(ServerEvents.CHANNEL_MEMBER_JOINED, {
        channelId,
        userId,
        username,
        timestamp: new Date(),
      });
    } catch (error) {
      logger.error('Failed to handle channel join', error, { userId, data });
      callback({
        success: false,
        error: {
          code: 'INTERNAL_ERROR',
          message: 'Failed to join channel',
        },
      });
    }
  }

  /**
   * 处理离开频道事件
   */
  private async handleChannelLeave(socket: TypedSocket, data: IChannelLeavePayload): Promise<void> {
    const userId = socket.data.userId;
    const username = socket.data.username;

    try {
      const { channelId } = data;

      // 离开房间
      await socket.leave(`channel:${channelId}`);
      socket.data.joinedChannels.delete(channelId);

      logger.info('User left channel', { socketId: socket.id, userId, username, channelId });

      // 广播成员离开
      socket.to(`channel:${channelId}`).emit(ServerEvents.CHANNEL_MEMBER_LEFT, {
        channelId,
        userId,
        username,
        timestamp: new Date(),
      });
    } catch (error) {
      logger.error('Failed to handle channel leave', error, { userId, data });
    }
  }

  /**
   * 处理开始输入事件
   */
  private handleTypingStart(socket: TypedSocket, data: ITypingPayload): void {
    const userId = socket.data.userId;
    const username = socket.data.username;

    try {
      const { channelId } = data;

      // 广播输入状态（不包括发送者自己）
      socket.to(`channel:${channelId}`).emit(ServerEvents.TYPING_START, {
        channelId,
        userId,
        username,
      });

      logger.debug('User started typing', { userId, username, channelId });
    } catch (error) {
      logger.error('Failed to handle typing start', error, { userId, data });
    }
  }

  /**
   * 处理停止输入事件
   */
  private handleTypingStop(socket: TypedSocket, data: ITypingPayload): void {
    const userId = socket.data.userId;
    const username = socket.data.username;

    try {
      const { channelId } = data;

      // 广播停止输入状态（不包括发送者自己）
      socket.to(`channel:${channelId}`).emit(ServerEvents.TYPING_STOP, {
        channelId,
        userId,
        username,
      });

      logger.debug('User stopped typing', { userId, username, channelId });
    } catch (error) {
      logger.error('Failed to handle typing stop', error, { userId, data });
    }
  }

  /**
   * 处理状态更新事件
   */
  private async handleStatusUpdate(socket: TypedSocket, data: IStatusUpdatePayload): Promise<void> {
    const userId = socket.data.userId;
    const username = socket.data.username;

    try {
      const { status } = data;

      // 更新用户状态
      if (status === 'away') {
        await onlineStatusService.setUserAway(userId);
      } else if (status === 'online') {
        await onlineStatusService.updateUserActivity(userId);
      }

      logger.info('User status updated', { userId, username, status });

      // 广播状态更新给所有频道成员
      const channelIds = Array.from(socket.data.joinedChannels || []);
      for (const channelId of channelIds) {
        const eventName = status === 'away' ? ServerEvents.USER_AWAY : ServerEvents.USER_ONLINE;
        socket.to(`channel:${channelId}`).emit(eventName, {
          userId,
          username,
          status: status as 'online' | 'away' | 'offline',
          timestamp: new Date(),
        });
      }
    } catch (error) {
      logger.error('Failed to handle status update', error, { userId, data });
    }
  }
}

// 导出单例
export const socketHandlerService = new SocketHandlerService();
export default socketHandlerService;
