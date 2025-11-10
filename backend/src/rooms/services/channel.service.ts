/**
 * 频道服务
 * 处理频道相关的业务逻辑
 */

import { Types } from 'mongoose';
import Channel, { IChannelDocument } from '@models/Channel';
import Message from '@models/Message';
import { ChannelType, ChannelRole, AppError, ErrorCode } from '@types';
import logger from '@common/utils/logger';

/**
 * 创建频道参数
 */
export interface CreateChannelParams {
  name: string;
  description?: string;
  type?: ChannelType;
  visibility?: ChannelType;
  tags?: string[];
  createdBy: string;
}

/**
 * 更新频道参数
 */
export interface UpdateChannelParams {
  name?: string;
  description?: string;
  visibility?: ChannelType;
  tags?: string[];
}

/**
 * 频道服务类
 */
class ChannelService {
  /**
   * 创建频道
   */
  async createChannel(params: CreateChannelParams): Promise<IChannelDocument> {
    const {
      name,
      description,
      type = ChannelType.PUBLIC,
      visibility,
      tags = [],
      createdBy,
    } = params;

    try {
      const channel = new Channel({
        name,
        description,
        type,
        visibility:
          visibility ?? (type === ChannelType.PRIVATE ? ChannelType.PRIVATE : ChannelType.PUBLIC),
        tags,
        createdBy: new Types.ObjectId(createdBy),
        members: [
          {
            userId: new Types.ObjectId(createdBy),
            role: ChannelRole.OWNER,
            joinedAt: new Date(),
            unreadCount: 0,
          },
        ],
      });

      await channel.save();

      logger.info('Channel created', {
        channelId: channel._id.toString(),
        name: channel.name,
        type: channel.type,
        createdBy,
      });

      return channel;
    } catch (error) {
      logger.error('Channel creation failed', error, { name, createdBy });
      throw new AppError(ErrorCode.INTERNAL_ERROR, 'Failed to create channel', 500);
    }
  }

  /**
   * 获取频道详情
   */
  async getChannelById(channelId: string): Promise<IChannelDocument> {
    try {
      const channel = await Channel.findById(channelId).populate(
        'members.userId',
        'username avatar status'
      );

      if (!channel) {
        throw new AppError(ErrorCode.CHANNEL_NOT_FOUND, 'Channel not found', 404);
      }

      return channel;
    } catch (error) {
      if (error instanceof AppError) {
        throw error;
      }
      logger.error('Get channel failed', error, { channelId });
      throw new AppError(ErrorCode.INTERNAL_ERROR, 'Failed to get channel', 500);
    }
  }

  /**
   * 获取用户的所有频道
   */
  async getUserChannels(userId: string): Promise<IChannelDocument[]> {
    try {
      const channels = await Channel.findUserChannels(new Types.ObjectId(userId));

      logger.debug('User channels retrieved', {
        userId,
        count: channels.length,
      });

      return channels;
    } catch (error) {
      logger.error('Get user channels failed', error, { userId });
      throw new AppError(ErrorCode.INTERNAL_ERROR, 'Failed to get user channels', 500);
    }
  }

  /**
   * 获取公开频道列表
   */
  async getPublicChannels(
    limit: number = 50,
    query?: string,
    tag?: string
  ): Promise<IChannelDocument[]> {
    try {
      const channels = await Channel.findPublicChannels(limit, query, tag);

      logger.debug('Public channels retrieved', { count: channels.length });

      return channels;
    } catch (error) {
      logger.error('Get public channels failed', error);
      throw new AppError(ErrorCode.INTERNAL_ERROR, 'Failed to get public channels', 500);
    }
  }

  /**
   * 更新频道信息
   */
  async updateChannel(
    channelId: string,
    userId: string,
    params: UpdateChannelParams
  ): Promise<IChannelDocument> {
    try {
      const channel = await this.getChannelById(channelId);

      // 权限检查：只有 owner 和 admin 可以修改
      const role = channel.getMemberRole(new Types.ObjectId(userId));
      if (role !== ChannelRole.OWNER && role !== ChannelRole.ADMIN) {
        throw new AppError(
          ErrorCode.INSUFFICIENT_PERMISSIONS,
          'Insufficient permissions to update channel',
          403
        );
      }

      // 更新字段
      if (params.name !== undefined) {
        channel.name = params.name;
      }
      if (params.description !== undefined) {
        channel.description = params.description;
      }
      if (params.visibility !== undefined) {
        channel.visibility = params.visibility;
      }
      if (params.tags !== undefined) {
        channel.tags = params.tags;
      }

      await channel.save();

      logger.info('Channel updated', {
        channelId,
        userId,
        updates: params,
      });

      return channel;
    } catch (error) {
      if (error instanceof AppError) {
        throw error;
      }
      logger.error('Update channel failed', error, { channelId, userId });
      throw new AppError(ErrorCode.INTERNAL_ERROR, 'Failed to update channel', 500);
    }
  }

  /**
   * 删除频道
   */
  async deleteChannel(channelId: string, userId: string): Promise<void> {
    try {
      const channel = await this.getChannelById(channelId);

      // 权限检查：只有 owner 可以删除
      if (channel.createdBy.toString() !== userId) {
        throw new AppError(
          ErrorCode.INSUFFICIENT_PERMISSIONS,
          'Only channel owner can delete the channel',
          403
        );
      }

      // 删除频道的所有消息
      await Message.deleteMany({ channelId: new Types.ObjectId(channelId) });

      // 删除频道
      await Channel.findByIdAndDelete(channelId);

      logger.info('Channel deleted', {
        channelId,
        userId,
        name: channel.name,
      });
    } catch (error) {
      if (error instanceof AppError) {
        throw error;
      }
      logger.error('Delete channel failed', error, { channelId, userId });
      throw new AppError(ErrorCode.INTERNAL_ERROR, 'Failed to delete channel', 500);
    }
  }

  /**
   * 添加成员到频道
   */
  async addMember(
    channelId: string,
    targetUserId: string,
    requestUserId: string,
    role: ChannelRole = ChannelRole.MEMBER
  ): Promise<IChannelDocument> {
    try {
      const channel = await this.getChannelById(channelId);

      // 权限检查：只有 owner 和 admin 可以添加成员
      const requestRole = channel.getMemberRole(new Types.ObjectId(requestUserId));
      if (requestRole !== ChannelRole.OWNER && requestRole !== ChannelRole.ADMIN) {
        throw new AppError(
          ErrorCode.INSUFFICIENT_PERMISSIONS,
          'Insufficient permissions to add members',
          403
        );
      }

      // 私有频道需要权限
      if (channel.type === ChannelType.PRIVATE && requestRole === null) {
        throw new AppError(
          ErrorCode.INSUFFICIENT_PERMISSIONS,
          'Cannot add members to private channel',
          403
        );
      }

      // 添加成员
      await channel.addMember(new Types.ObjectId(targetUserId), role);

      logger.info('Member added to channel', {
        channelId,
        targetUserId,
        requestUserId,
        role,
      });

      return channel;
    } catch (error) {
      if (error instanceof AppError) {
        throw error;
      }
      logger.error('Add member failed', error, { channelId, targetUserId });
      throw new AppError(ErrorCode.INTERNAL_ERROR, 'Failed to add member', 500);
    }
  }

  /**
   * 从频道移除成员
   */
  async removeMember(
    channelId: string,
    targetUserId: string,
    requestUserId: string
  ): Promise<IChannelDocument> {
    try {
      const channel = await this.getChannelById(channelId);

      // 权限检查：owner 和 admin 可以移除其他人，用户可以移除自己
      const requestRole = channel.getMemberRole(new Types.ObjectId(requestUserId));
      const isSelf = targetUserId === requestUserId;

      if (!isSelf && requestRole !== ChannelRole.OWNER && requestRole !== ChannelRole.ADMIN) {
        throw new AppError(
          ErrorCode.INSUFFICIENT_PERMISSIONS,
          'Insufficient permissions to remove members',
          403
        );
      }

      // 移除成员
      await channel.removeMember(new Types.ObjectId(targetUserId));

      logger.info('Member removed from channel', {
        channelId,
        targetUserId,
        requestUserId,
        isSelf,
      });

      return channel;
    } catch (error) {
      if (error instanceof AppError) {
        throw error;
      }
      logger.error('Remove member failed', error, { channelId, targetUserId });
      throw new AppError(ErrorCode.INTERNAL_ERROR, 'Failed to remove member', 500);
    }
  }

  /**
   * 更新成员角色
   */
  async updateMemberRole(
    channelId: string,
    targetUserId: string,
    requestUserId: string,
    newRole: ChannelRole
  ): Promise<IChannelDocument> {
    try {
      const channel = await this.getChannelById(channelId);

      // 权限检查：只有 owner 可以修改角色
      if (channel.createdBy.toString() !== requestUserId) {
        throw new AppError(
          ErrorCode.INSUFFICIENT_PERMISSIONS,
          'Only channel owner can change member roles',
          403
        );
      }

      // 不能将成员设置为 owner
      if (newRole === ChannelRole.OWNER) {
        throw new AppError(ErrorCode.VALIDATION_ERROR, 'Cannot assign owner role to members', 400);
      }

      // 更新角色
      await channel.updateMemberRole(new Types.ObjectId(targetUserId), newRole);

      logger.info('Member role updated', {
        channelId,
        targetUserId,
        requestUserId,
        newRole,
      });

      return channel;
    } catch (error) {
      if (error instanceof AppError) {
        throw error;
      }
      logger.error('Update member role failed', error, { channelId, targetUserId });
      throw new AppError(ErrorCode.INTERNAL_ERROR, 'Failed to update member role', 500);
    }
  }

  /**
   * 加入公开频道
   */
  async joinChannel(channelId: string, userId: string): Promise<IChannelDocument> {
    try {
      const channel = await this.getChannelById(channelId);

      // 只能加入公开频道
      if ((channel.visibility ?? channel.type) !== ChannelType.PUBLIC) {
        throw new AppError(ErrorCode.FORBIDDEN, 'Can only join public channels', 403);
      }

      // 添加为普通成员
      await channel.addMember(new Types.ObjectId(userId), ChannelRole.MEMBER);

      logger.info('User joined channel', {
        channelId,
        userId,
      });

      return channel;
    } catch (error) {
      if (error instanceof AppError) {
        throw error;
      }
      logger.error('Join channel failed', error, { channelId, userId });
      throw new AppError(ErrorCode.INTERNAL_ERROR, 'Failed to join channel', 500);
    }
  }

  /**
   * 离开频道
   */
  async leaveChannel(channelId: string, userId: string): Promise<void> {
    try {
      const channel = await this.getChannelById(channelId);

      // 移除自己
      await channel.removeMember(new Types.ObjectId(userId));

      logger.info('User left channel', {
        channelId,
        userId,
      });
    } catch (error) {
      if (error instanceof AppError) {
        throw error;
      }
      logger.error('Leave channel failed', error, { channelId, userId });
      throw new AppError(ErrorCode.INTERNAL_ERROR, 'Failed to leave channel', 500);
    }
  }

  /**
   * 检查用户是否是频道成员
   */
  async isMember(channelId: string, userId: string): Promise<boolean> {
    try {
      const channel = await Channel.findById(channelId);
      if (!channel) {
        return false;
      }

      return channel.isMember(new Types.ObjectId(userId));
    } catch (error) {
      logger.error('Check membership failed', error, { channelId, userId });
      return false;
    }
  }

  /**
   * 获取成员角色
   */
  async getMemberRole(channelId: string, userId: string): Promise<ChannelRole | null> {
    try {
      const channel = await Channel.findById(channelId);
      if (!channel) {
        return null;
      }

      return channel.getMemberRole(new Types.ObjectId(userId));
    } catch (error) {
      logger.error('Get member role failed', error, { channelId, userId });
      return null;
    }
  }
}

export default new ChannelService();
