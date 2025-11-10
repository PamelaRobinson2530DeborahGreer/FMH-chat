/**
 * 频道缓存服务
 * 缓存频道基本信息、成员列表等，减少数据库查询
 */

import { Types } from 'mongoose';
import { cacheService, CachePrefix, CacheTTL } from '@common/services/cache.service';
import logger from '@common/utils/logger';
import { IChannel, IChannelMember, ChannelRole, ChannelType } from '../../types';
import Channel from '@models/Channel';

/**
 * 频道缓存信息（精简版，用于列表展示）
 */
export interface ICachedChannelInfo {
  _id: string;
  name: string;
  description?: string;
  type: ChannelType;
  createdBy: string;
  memberCount: number;
  createdAt: string;
  updatedAt: string;
}

/**
 * 频道成员缓存信息
 */
export interface ICachedChannelMember {
  userId: string;
  role: ChannelRole;
  joinedAt: string;
  unreadCount: number;
}

/**
 * 频道缓存服务类
 */
class ChannelCacheService {
  /**
   * 生成频道信息缓存键
   */
  private getChannelInfoKey(channelId: string | Types.ObjectId): string {
    return `${CachePrefix.CHANNEL_INFO}${channelId.toString()}`;
  }

  /**
   * 生成频道成员列表缓存键
   */
  private getChannelMembersKey(channelId: string | Types.ObjectId): string {
    return `${CachePrefix.CHANNEL_MEMBERS}${channelId.toString()}`;
  }

  /**
   * 生成用户角色缓存键
   */
  private getUserRoleKey(
    channelId: string | Types.ObjectId,
    userId: string | Types.ObjectId
  ): string {
    return `${CachePrefix.USER_ROLE}${channelId.toString()}:${userId.toString()}`;
  }

  /**
   * 生成公共频道列表缓存键
   */
  private getPublicChannelsKey(): string {
    return CachePrefix.PUBLIC_CHANNELS;
  }

  /**
   * 缓存频道基本信息
   * @param channelId 频道 ID
   * @param channel 频道文档（可选，如果没有会从数据库加载）
   */
  async cacheChannelInfo(channelId: string | Types.ObjectId, channel?: IChannel): Promise<void> {
    try {
      const key = this.getChannelInfoKey(channelId);

      // 如果没有传入 channel，从数据库加载
      let channelDoc = channel;
      if (!channelDoc) {
        const doc = await Channel.findById(channelId).lean();
        if (!doc) {
          logger.warn('Channel not found for caching', { channelId: channelId.toString() });
          return;
        }
        channelDoc = doc as IChannel;
      }

      // 构建缓存对象（精简版）
      const cachedInfo: ICachedChannelInfo = {
        _id: channelDoc._id.toString(),
        name: channelDoc.name,
        description: channelDoc.description,
        type: channelDoc.type,
        createdBy: channelDoc.createdBy.toString(),
        memberCount: channelDoc.members.length,
        createdAt: channelDoc.createdAt.toISOString(),
        updatedAt: channelDoc.updatedAt.toISOString(),
      };

      await cacheService.setObject(key, cachedInfo, CacheTTL.CHANNEL_INFO);
      logger.debug('Channel info cached', { channelId: channelId.toString() });
    } catch (error) {
      logger.error('Failed to cache channel info', error, { channelId: channelId.toString() });
      // 不抛出错误，缓存失败不应该影响主业务
    }
  }

  /**
   * 获取频道基本信息（优先从缓存）
   * @param channelId 频道 ID
   * @returns 频道信息
   */
  async getChannelInfo(channelId: string | Types.ObjectId): Promise<ICachedChannelInfo | null> {
    try {
      const key = this.getChannelInfoKey(channelId);

      // 尝试从缓存获取
      const cached = await cacheService.getObject<ICachedChannelInfo>(key);
      if (cached) {
        logger.debug('Channel info cache hit', { channelId: channelId.toString() });
        return cached;
      }

      // 缓存未命中，从数据库加载并缓存
      logger.debug('Channel info cache miss', { channelId: channelId.toString() });
      const channel = await Channel.findById(channelId).lean();
      if (!channel) {
        return null;
      }

      // 异步缓存（不等待）
      void this.cacheChannelInfo(channelId, channel as IChannel);

      // 返回数据
      return {
        _id: channel._id.toString(),
        name: channel.name,
        description: channel.description,
        type: channel.type,
        createdBy: channel.createdBy.toString(),
        memberCount: channel.members.length,
        createdAt: channel.createdAt.toISOString(),
        updatedAt: channel.updatedAt.toISOString(),
      };
    } catch (error) {
      logger.error('Failed to get channel info', error, { channelId: channelId.toString() });
      return null;
    }
  }

  /**
   * 缓存频道成员列表
   * @param channelId 频道 ID
   * @param members 成员列表（可选）
   */
  async cacheChannelMembers(
    channelId: string | Types.ObjectId,
    members?: IChannelMember[]
  ): Promise<void> {
    try {
      const key = this.getChannelMembersKey(channelId);

      // 如果没有传入 members，从数据库加载
      let memberList = members;
      if (!memberList) {
        const channel = await Channel.findById(channelId).lean();
        if (!channel) {
          logger.warn('Channel not found for caching members', { channelId: channelId.toString() });
          return;
        }
        memberList = channel.members;
      }

      // 构建缓存对象
      const cachedMembers: ICachedChannelMember[] = (memberList || []).map((m) => ({
        userId: m.userId.toString(),
        role: m.role,
        joinedAt: m.joinedAt.toISOString(),
        unreadCount: m.unreadCount,
      }));

      await cacheService.setObject(key, cachedMembers, CacheTTL.CHANNEL_MEMBERS);
      logger.debug('Channel members cached', {
        channelId: channelId.toString(),
        count: cachedMembers.length,
      });
    } catch (error) {
      logger.error('Failed to cache channel members', error, { channelId: channelId.toString() });
    }
  }

  /**
   * 获取频道成员列表（优先从缓存）
   * @param channelId 频道 ID
   * @returns 成员列表
   */
  async getChannelMembers(channelId: string | Types.ObjectId): Promise<ICachedChannelMember[]> {
    try {
      const key = this.getChannelMembersKey(channelId);

      // 尝试从缓存获取
      const cached = await cacheService.getObject<ICachedChannelMember[]>(key);
      if (cached) {
        logger.debug('Channel members cache hit', { channelId: channelId.toString() });
        return cached;
      }

      // 缓存未命中，从数据库加载
      logger.debug('Channel members cache miss', { channelId: channelId.toString() });
      const channel = await Channel.findById(channelId).lean();
      if (!channel) {
        return [];
      }

      // 异步缓存（不等待）
      void this.cacheChannelMembers(channelId, channel.members);

      // 返回数据
      return channel.members.map((m: IChannelMember) => ({
        userId: m.userId.toString(),
        role: m.role,
        joinedAt: m.joinedAt.toISOString(),
        unreadCount: m.unreadCount,
      }));
    } catch (error) {
      logger.error('Failed to get channel members', error, { channelId: channelId.toString() });
      return [];
    }
  }

  /**
   * 缓存用户在频道中的角色
   * @param channelId 频道 ID
   * @param userId 用户 ID
   * @param role 角色
   */
  async cacheUserRole(
    channelId: string | Types.ObjectId,
    userId: string | Types.ObjectId,
    role: ChannelRole
  ): Promise<void> {
    try {
      const key = this.getUserRoleKey(channelId, userId);
      await cacheService.set(key, role, CacheTTL.USER_ROLE);
      logger.debug('User role cached', {
        channelId: channelId.toString(),
        userId: userId.toString(),
        role,
      });
    } catch (error) {
      logger.error('Failed to cache user role', error, {
        channelId: channelId.toString(),
        userId: userId.toString(),
      });
    }
  }

  /**
   * 获取用户在频道中的角色（优先从缓存）
   * @param channelId 频道 ID
   * @param userId 用户 ID
   * @returns 角色或 null
   */
  async getUserRole(
    channelId: string | Types.ObjectId,
    userId: string | Types.ObjectId
  ): Promise<ChannelRole | null> {
    try {
      const key = this.getUserRoleKey(channelId, userId);

      // 尝试从缓存获取
      const cached = await cacheService.get(key);
      if (cached) {
        logger.debug('User role cache hit', {
          channelId: channelId.toString(),
          userId: userId.toString(),
        });
        return cached as ChannelRole;
      }

      // 缓存未命中，从数据库加载
      logger.debug('User role cache miss', {
        channelId: channelId.toString(),
        userId: userId.toString(),
      });
      const channel = await Channel.findById(channelId).lean();
      if (!channel) {
        return null;
      }

      const member = channel.members.find(
        (m: IChannelMember) => m.userId.toString() === userId.toString()
      );
      if (!member) {
        return null;
      }

      // 异步缓存（不等待）
      void this.cacheUserRole(channelId, userId, member.role);

      return member.role;
    } catch (error) {
      logger.error('Failed to get user role', error, {
        channelId: channelId.toString(),
        userId: userId.toString(),
      });
      return null;
    }
  }

  /**
   * 缓存公共频道列表
   * @param channels 频道列表
   */
  async cachePublicChannels(channels: IChannel[]): Promise<void> {
    try {
      const key = this.getPublicChannelsKey();

      const cachedChannels: ICachedChannelInfo[] = channels.map((c: IChannel) => ({
        _id: c._id.toString(),
        name: c.name,
        description: c.description,
        type: c.type,
        createdBy: c.createdBy.toString(),
        memberCount: c.members.length,
        createdAt: c.createdAt.toISOString(),
        updatedAt: c.updatedAt.toISOString(),
      }));

      await cacheService.setObject(key, cachedChannels, CacheTTL.PUBLIC_CHANNELS);
      logger.debug('Public channels cached', { count: cachedChannels.length });
    } catch (error) {
      logger.error('Failed to cache public channels', error);
    }
  }

  /**
   * 获取公共频道列表（优先从缓存）
   * @returns 公共频道列表
   */
  async getPublicChannels(): Promise<ICachedChannelInfo[]> {
    try {
      const key = this.getPublicChannelsKey();

      // 尝试从缓存获取
      const cached = await cacheService.getObject<ICachedChannelInfo[]>(key);
      if (cached) {
        logger.debug('Public channels cache hit');
        return cached;
      }

      // 缓存未命中，从数据库加载
      logger.debug('Public channels cache miss');
      const channels = await Channel.find({ type: ChannelType.PUBLIC }).lean();

      // 异步缓存（不等待）
      void this.cachePublicChannels(channels as IChannel[]);

      // 返回数据
      return channels.map((c) => ({
        _id: c._id.toString(),
        name: c.name,
        description: c.description,
        type: c.type,
        createdBy: c.createdBy.toString(),
        memberCount: c.members.length,
        createdAt: c.createdAt.toISOString(),
        updatedAt: c.updatedAt.toISOString(),
      }));
    } catch (error) {
      logger.error('Failed to get public channels', error);
      return [];
    }
  }

  /**
   * 使频道信息缓存失效
   * @param channelId 频道 ID
   */
  async invalidateChannelInfo(channelId: string | Types.ObjectId): Promise<void> {
    try {
      const key = this.getChannelInfoKey(channelId);
      await cacheService.del(key);
      logger.debug('Channel info cache invalidated', { channelId: channelId.toString() });
    } catch (error) {
      logger.error('Failed to invalidate channel info', error, { channelId: channelId.toString() });
    }
  }

  /**
   * 使频道成员缓存失效
   * @param channelId 频道 ID
   */
  async invalidateChannelMembers(channelId: string | Types.ObjectId): Promise<void> {
    try {
      const key = this.getChannelMembersKey(channelId);
      await cacheService.del(key);
      logger.debug('Channel members cache invalidated', { channelId: channelId.toString() });
    } catch (error) {
      logger.error('Failed to invalidate channel members', error, {
        channelId: channelId.toString(),
      });
    }
  }

  /**
   * 使用户角色缓存失效
   * @param channelId 频道 ID
   * @param userId 用户 ID
   */
  async invalidateUserRole(
    channelId: string | Types.ObjectId,
    userId: string | Types.ObjectId
  ): Promise<void> {
    try {
      const key = this.getUserRoleKey(channelId, userId);
      await cacheService.del(key);
      logger.debug('User role cache invalidated', {
        channelId: channelId.toString(),
        userId: userId.toString(),
      });
    } catch (error) {
      logger.error('Failed to invalidate user role', error, {
        channelId: channelId.toString(),
        userId: userId.toString(),
      });
    }
  }

  /**
   * 使公共频道列表缓存失效
   */
  async invalidatePublicChannels(): Promise<void> {
    try {
      const key = this.getPublicChannelsKey();
      await cacheService.del(key);
      logger.debug('Public channels cache invalidated');
    } catch (error) {
      logger.error('Failed to invalidate public channels', error);
    }
  }

  /**
   * 使频道相关的所有缓存失效
   * @param channelId 频道 ID
   */
  async invalidateAllChannelCache(channelId: string | Types.ObjectId): Promise<void> {
    try {
      await Promise.all([
        this.invalidateChannelInfo(channelId),
        this.invalidateChannelMembers(channelId),
        this.invalidatePublicChannels(), // 频道变更可能影响公共频道列表
      ]);
      logger.debug('All channel cache invalidated', { channelId: channelId.toString() });
    } catch (error) {
      logger.error('Failed to invalidate all channel cache', error, {
        channelId: channelId.toString(),
      });
    }
  }
}

// 导出单例
export const channelCacheService = new ChannelCacheService();
export default channelCacheService;
