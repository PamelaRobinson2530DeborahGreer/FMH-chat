/**
 * 消息服务
 * 处理消息相关的业务逻辑（历史消息查询）
 */

import { Types } from 'mongoose';
import Message, { IMessageDocument } from '@models/Message';
import Channel from '@models/Channel';
import { AppError, ErrorCode } from '@types';
import logger from '@common/utils/logger';
import { config } from '@config/index';

/**
 * 查询消息参数
 */
export interface GetMessagesParams {
  channelId: string;
  limit?: number;
  before?: string; // ISO 时间字符串
}

/**
 * 消息服务类
 */
class MessageService {
  /**
   * 获取频道历史消息
   */
  async getChannelMessages(params: GetMessagesParams, userId: string): Promise<IMessageDocument[]> {
    const { channelId, limit = config.message.defaultLimit, before } = params;

    try {
      // 检查用户是否是频道成员
      const channel = await Channel.findById(channelId);
      if (!channel) {
        throw new AppError(ErrorCode.CHANNEL_NOT_FOUND, 'Channel not found', 404);
      }

      const isMember = channel.isMember(new Types.ObjectId(userId));
      if (!isMember) {
        throw new AppError(
          ErrorCode.NOT_CHANNEL_MEMBER,
          'You are not a member of this channel',
          403
        );
      }

      // 查询消息
      const options: { limit: number; before?: Date } = { limit };
      if (before) {
        options.before = new Date(before);
      }

      const messages = await Message.findByChannel(new Types.ObjectId(channelId), options);

      logger.debug('Channel messages retrieved', {
        channelId,
        userId,
        count: messages.length,
      });

      return messages.reverse(); // 返回时间正序
    } catch (error) {
      if (error instanceof AppError) {
        throw error;
      }
      logger.error('Get channel messages failed', error, { channelId, userId });
      throw new AppError(ErrorCode.INTERNAL_ERROR, 'Failed to get messages', 500);
    }
  }

  /**
   * 获取用户的所有消息
   */
  async getUserMessages(userId: string, limit: number = 100): Promise<IMessageDocument[]> {
    try {
      const messages = await Message.findByUser(new Types.ObjectId(userId), limit);

      logger.debug('User messages retrieved', {
        userId,
        count: messages.length,
      });

      return messages;
    } catch (error) {
      logger.error('Get user messages failed', error, { userId });
      throw new AppError(ErrorCode.INTERNAL_ERROR, 'Failed to get user messages', 500);
    }
  }

  /**
   * 获取消息详情
   */
  async getMessageById(messageId: string, userId: string): Promise<IMessageDocument> {
    try {
      const message = await Message.findById(messageId).populate('userId', 'username avatar');

      if (!message) {
        throw new AppError(ErrorCode.MESSAGE_NOT_FOUND, 'Message not found', 404);
      }

      // 检查权限：必须是频道成员
      const channel = await Channel.findById(message.channelId);
      if (!channel) {
        throw new AppError(ErrorCode.CHANNEL_NOT_FOUND, 'Channel not found', 404);
      }

      const isMember = channel.isMember(new Types.ObjectId(userId));
      if (!isMember) {
        throw new AppError(
          ErrorCode.NOT_CHANNEL_MEMBER,
          'You are not a member of this channel',
          403
        );
      }

      return message;
    } catch (error) {
      if (error instanceof AppError) {
        throw error;
      }
      logger.error('Get message failed', error, { messageId, userId });
      throw new AppError(ErrorCode.INTERNAL_ERROR, 'Failed to get message', 500);
    }
  }

  /**
   * 删除消息（软删除）
   */
  async deleteMessage(messageId: string, userId: string): Promise<void> {
    try {
      const message = await Message.findById(messageId);

      if (!message) {
        throw new AppError(ErrorCode.MESSAGE_NOT_FOUND, 'Message not found', 404);
      }

      // 检查权限：只能删除自己的消息
      if (message.userId.toString() !== userId) {
        throw new AppError(
          ErrorCode.INSUFFICIENT_PERMISSIONS,
          'You can only delete your own messages',
          403
        );
      }

      // 软删除
      await message.markAsDeleted();

      logger.info('Message deleted', {
        messageId,
        userId,
        channelId: message.channelId.toString(),
      });
    } catch (error) {
      if (error instanceof AppError) {
        throw error;
      }
      logger.error('Delete message failed', error, { messageId, userId });
      throw new AppError(ErrorCode.INTERNAL_ERROR, 'Failed to delete message', 500);
    }
  }

  /**
   * 编辑消息
   */
  async editMessage(
    messageId: string,
    userId: string,
    newContent: string
  ): Promise<IMessageDocument> {
    try {
      const message = await Message.findById(messageId);

      if (!message) {
        throw new AppError(ErrorCode.MESSAGE_NOT_FOUND, 'Message not found', 404);
      }

      // 检查权限：只能编辑自己的消息
      if (message.userId.toString() !== userId) {
        throw new AppError(
          ErrorCode.INSUFFICIENT_PERMISSIONS,
          'You can only edit your own messages',
          403
        );
      }

      // 更新内容
      await message.updateContent(newContent);

      logger.info('Message edited', {
        messageId,
        userId,
        channelId: message.channelId.toString(),
      });

      return message;
    } catch (error) {
      if (error instanceof AppError) {
        throw error;
      }
      logger.error('Edit message failed', error, { messageId, userId });
      throw new AppError(ErrorCode.INTERNAL_ERROR, 'Failed to edit message', 500);
    }
  }

  /**
   * 统计频道消息数
   */
  async getChannelMessageCount(channelId: string): Promise<number> {
    try {
      return await Message.countByChannel(new Types.ObjectId(channelId));
    } catch (error) {
      logger.error('Get message count failed', error, { channelId });
      return 0;
    }
  }
}

export default new MessageService();
