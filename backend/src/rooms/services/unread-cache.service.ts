/**
 * 未读消息计数缓存服务
 * 缓存用户在各频道的未读消息数，支持高性能实时更新
 */

import { Types } from 'mongoose';
import { cacheService, CachePrefix, CacheTTL } from '@common/services/cache.service';
import logger from '@common/utils/logger';
import Channel from '@models/Channel';

/**
 * 未读消息计数信息
 */
export interface IUnreadCount {
  channelId: string;
  userId: string;
  count: number;
  lastUpdatedAt: Date;
}

/**
 * 未读消息计数缓存服务类
 */
class UnreadCacheService {
  /**
   * 生成未读消息计数缓存键
   */
  private getUnreadCountKey(
    channelId: string | Types.ObjectId,
    userId: string | Types.ObjectId
  ): string {
    return `${CachePrefix.UNREAD_COUNT}${channelId.toString()}:${userId.toString()}`;
  }

  /**
   * 生成用户所有未读计数的前缀（用于批量查询）
   */
  private getUserUnreadPrefix(userId: string | Types.ObjectId): string {
    return `${CachePrefix.UNREAD_COUNT}*:${userId.toString()}`;
  }

  /**
   * 缓存未读消息计数
   * @param channelId 频道 ID
   * @param userId 用户 ID
   * @param count 未读数量
   */
  async cacheUnreadCount(
    channelId: string | Types.ObjectId,
    userId: string | Types.ObjectId,
    count: number
  ): Promise<void> {
    try {
      const key = this.getUnreadCountKey(channelId, userId);
      await cacheService.set(key, count.toString(), CacheTTL.UNREAD_COUNT);
      logger.debug('Unread count cached', {
        channelId: channelId.toString(),
        userId: userId.toString(),
        count,
      });
    } catch (error) {
      logger.error('Failed to cache unread count', error, {
        channelId: channelId.toString(),
        userId: userId.toString(),
      });
    }
  }

  /**
   * 获取未读消息计数（优先从缓存）
   * @param channelId 频道 ID
   * @param userId 用户 ID
   * @returns 未读数量
   */
  async getUnreadCount(
    channelId: string | Types.ObjectId,
    userId: string | Types.ObjectId
  ): Promise<number> {
    try {
      const key = this.getUnreadCountKey(channelId, userId);

      // 尝试从缓存获取
      const cached = await cacheService.get(key);
      if (cached !== null) {
        logger.debug('Unread count cache hit', {
          channelId: channelId.toString(),
          userId: userId.toString(),
        });
        return parseInt(cached, 10);
      }

      // 缓存未命中，从数据库加载
      logger.debug('Unread count cache miss', {
        channelId: channelId.toString(),
        userId: userId.toString(),
      });
      const channel = await Channel.findById(channelId).lean();
      if (!channel) {
        return 0;
      }

      const member = channel.members.find((m) => m.userId.toString() === userId.toString());
      if (!member) {
        return 0;
      }

      const count = member.unreadCount || 0;

      // 异步缓存（不等待）
      void this.cacheUnreadCount(channelId, userId, count);

      return count;
    } catch (error) {
      logger.error('Failed to get unread count', error, {
        channelId: channelId.toString(),
        userId: userId.toString(),
      });
      return 0;
    }
  }

  /**
   * 增加未读消息计数
   * @param channelId 频道 ID
   * @param userId 用户 ID
   * @param increment 增量（默认 1）
   * @returns 新的未读数量
   */
  async incrementUnreadCount(
    channelId: string | Types.ObjectId,
    userId: string | Types.ObjectId,
    increment = 1
  ): Promise<number> {
    try {
      const key = this.getUnreadCountKey(channelId, userId);

      // 检查缓存是否存在
      const exists = await cacheService.exists(key);

      if (exists) {
        // 缓存存在，直接递增
        const newCount = await cacheService.incrBy(key, increment);
        await cacheService.expire(key, CacheTTL.UNREAD_COUNT); // 刷新 TTL
        logger.debug('Unread count incremented in cache', {
          channelId: channelId.toString(),
          userId: userId.toString(),
          newCount,
        });
        return newCount;
      } else {
        // 缓存不存在，从数据库加载后递增
        const currentCount = await this.getUnreadCount(channelId, userId);
        const newCount = currentCount + increment;
        await this.cacheUnreadCount(channelId, userId, newCount);
        logger.debug('Unread count incremented (loaded from DB)', {
          channelId: channelId.toString(),
          userId: userId.toString(),
          newCount,
        });
        return newCount;
      }
    } catch (error) {
      logger.error('Failed to increment unread count', error, {
        channelId: channelId.toString(),
        userId: userId.toString(),
      });
      return 0;
    }
  }

  /**
   * 重置未读消息计数（用户阅读消息后）
   * @param channelId 频道 ID
   * @param userId 用户 ID
   */
  async resetUnreadCount(
    channelId: string | Types.ObjectId,
    userId: string | Types.ObjectId
  ): Promise<void> {
    try {
      const key = this.getUnreadCountKey(channelId, userId);
      await cacheService.set(key, '0', CacheTTL.UNREAD_COUNT);
      logger.debug('Unread count reset', {
        channelId: channelId.toString(),
        userId: userId.toString(),
      });
    } catch (error) {
      logger.error('Failed to reset unread count', error, {
        channelId: channelId.toString(),
        userId: userId.toString(),
      });
    }
  }

  /**
   * 批量获取用户的未读消息计数
   * @param userId 用户 ID
   * @param channelIds 频道 ID 列表
   * @returns 未读计数 Map（channelId -> count）
   */
  async batchGetUnreadCounts(
    userId: string | Types.ObjectId,
    channelIds: (string | Types.ObjectId)[]
  ): Promise<Map<string, number>> {
    const unreadMap = new Map<string, number>();

    try {
      // 并发查询所有频道的未读数
      await Promise.all(
        channelIds.map(async (channelId) => {
          const count = await this.getUnreadCount(channelId, userId);
          unreadMap.set(channelId.toString(), count);
        })
      );

      logger.debug('Batch unread counts retrieved', {
        userId: userId.toString(),
        count: channelIds.length,
      });
    } catch (error) {
      logger.error('Failed to batch get unread counts', error, { userId: userId.toString() });
    }

    return unreadMap;
  }

  /**
   * 批量增加未读消息计数（向多个用户推送同一条消息时）
   * @param channelId 频道 ID
   * @param userIds 用户 ID 列表（不包括发送者）
   * @param increment 增量（默认 1）
   */
  async batchIncrementUnreadCount(
    channelId: string | Types.ObjectId,
    userIds: (string | Types.ObjectId)[],
    increment = 1
  ): Promise<void> {
    try {
      // 并发递增所有用户的未读数
      await Promise.all(
        userIds.map(async (userId) => {
          await this.incrementUnreadCount(channelId, userId, increment);
        })
      );

      logger.debug('Batch unread counts incremented', {
        channelId: channelId.toString(),
        userCount: userIds.length,
        increment,
      });
    } catch (error) {
      logger.error('Failed to batch increment unread counts', error, {
        channelId: channelId.toString(),
      });
    }
  }

  /**
   * 获取用户的总未读消息数（所有频道）
   * @param userId 用户 ID
   * @returns 总未读数
   */
  async getTotalUnreadCount(userId: string | Types.ObjectId): Promise<number> {
    try {
      // 从数据库查询用户所有频道
      const channels = await Channel.find({ 'members.userId': userId }).lean();

      let totalUnread = 0;
      for (const channel of channels) {
        const member = channel.members.find((m) => m.userId.toString() === userId.toString());
        if (member) {
          totalUnread += member.unreadCount || 0;
        }
      }

      logger.debug('Total unread count calculated', { userId: userId.toString(), totalUnread });
      return totalUnread;
    } catch (error) {
      logger.error('Failed to get total unread count', error, { userId: userId.toString() });
      return 0;
    }
  }

  /**
   * 使未读计数缓存失效
   * @param channelId 频道 ID
   * @param userId 用户 ID
   */
  async invalidateUnreadCount(
    channelId: string | Types.ObjectId,
    userId: string | Types.ObjectId
  ): Promise<void> {
    try {
      const key = this.getUnreadCountKey(channelId, userId);
      await cacheService.del(key);
      logger.debug('Unread count cache invalidated', {
        channelId: channelId.toString(),
        userId: userId.toString(),
      });
    } catch (error) {
      logger.error('Failed to invalidate unread count', error, {
        channelId: channelId.toString(),
        userId: userId.toString(),
      });
    }
  }

  /**
   * 使用户所有频道的未读计数缓存失效
   * @param userId 用户 ID
   */
  async invalidateAllUserUnreadCounts(userId: string | Types.ObjectId): Promise<void> {
    try {
      const pattern = this.getUserUnreadPrefix(userId);
      await cacheService.delPattern(pattern);
      logger.debug('All user unread counts invalidated', { userId: userId.toString() });
    } catch (error) {
      logger.error('Failed to invalidate all user unread counts', error, {
        userId: userId.toString(),
      });
    }
  }

  /**
   * 同步缓存到数据库（定期任务或关键操作前调用）
   * @param channelId 频道 ID
   * @param userId 用户 ID
   */
  async syncUnreadCountToDatabase(
    channelId: string | Types.ObjectId,
    userId: string | Types.ObjectId
  ): Promise<void> {
    try {
      const key = this.getUnreadCountKey(channelId, userId);
      const cached = await cacheService.get(key);

      if (cached === null) {
        return; // 没有缓存，无需同步
      }

      const count = parseInt(cached, 10);

      // 更新数据库
      await Channel.updateOne(
        { _id: channelId, 'members.userId': userId },
        { $set: { 'members.$.unreadCount': count } }
      );

      logger.debug('Unread count synced to database', {
        channelId: channelId.toString(),
        userId: userId.toString(),
        count,
      });
    } catch (error) {
      logger.error('Failed to sync unread count to database', error, {
        channelId: channelId.toString(),
        userId: userId.toString(),
      });
      throw error;
    }
  }
}

// 导出单例
export const unreadCacheService = new UnreadCacheService();
export default unreadCacheService;
