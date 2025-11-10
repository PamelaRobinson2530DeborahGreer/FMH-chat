/**
 * 用户在线状态服务
 * 管理用户在线/离线状态，支持多设备场景
 */

import { Types } from 'mongoose';
import { cacheService, CachePrefix, CacheTTL } from './cache.service';
import logger from '@common/utils/logger';

/**
 * 用户状态枚举
 */
export enum UserStatus {
  ONLINE = 'online',
  OFFLINE = 'offline',
  AWAY = 'away', // 离开（超过 5 分钟未活动）
}

/**
 * 用户在线状态详情
 */
export interface IOnlineStatus {
  userId: string;
  status: UserStatus;
  lastActiveAt: Date;
  socketIds: string[]; // 多设备场景：用户可能有多个 socket 连接
  deviceCount: number;
}

/**
 * 在线状态服务类
 */
class OnlineStatusService {
  /**
   * 生成用户在线状态缓存键
   */
  private getUserOnlineKey(userId: string | Types.ObjectId): string {
    return `${CachePrefix.USER_ONLINE}${userId.toString()}`;
  }

  /**
   * 生成用户状态缓存键（online/away/offline）
   */
  private getUserStatusKey(userId: string | Types.ObjectId): string {
    return `${CachePrefix.USER_STATUS}${userId.toString()}`;
  }

  /**
   * 设置用户在线状态
   * @param userId 用户 ID
   * @param socketId Socket.IO 连接 ID
   */
  async setUserOnline(userId: string | Types.ObjectId, socketId: string): Promise<void> {
    try {
      const key = this.getUserOnlineKey(userId);
      const statusKey = this.getUserStatusKey(userId);

      // 将 socketId 添加到用户的在线 Set 中
      await cacheService.sadd(key, socketId);

      // 设置 TTL（60 秒）- 如果用户断线未清理，60 秒后自动过期
      await cacheService.expire(key, CacheTTL.USER_ONLINE);

      // 设置用户状态为在线
      await cacheService.set(statusKey, UserStatus.ONLINE, CacheTTL.USER_STATUS);

      logger.debug('User online status set', { userId: userId.toString(), socketId });
    } catch (error) {
      logger.error('Failed to set user online', error, { userId: userId.toString(), socketId });
      throw error;
    }
  }

  /**
   * 移除用户在线状态（单个设备断开）
   * @param userId 用户 ID
   * @param socketId Socket.IO 连接 ID
   */
  async setUserOffline(userId: string | Types.ObjectId, socketId: string): Promise<void> {
    try {
      const key = this.getUserOnlineKey(userId);
      const statusKey = this.getUserStatusKey(userId);

      // 从 Set 中移除 socketId
      await cacheService.srem(key, socketId);

      // 检查是否还有其他设备在线
      const remainingSocketIds = await cacheService.smembers(key);

      if (remainingSocketIds.length === 0) {
        // 所有设备都已断开，设置为离线
        await cacheService.set(statusKey, UserStatus.OFFLINE, CacheTTL.USER_STATUS);
        logger.debug('User offline (all devices)', { userId: userId.toString() });
      } else {
        logger.debug('User still online on other devices', {
          userId: userId.toString(),
          remainingDevices: remainingSocketIds.length,
        });
      }
    } catch (error) {
      logger.error('Failed to set user offline', error, { userId: userId.toString(), socketId });
      throw error;
    }
  }

  /**
   * 更新用户活跃时间（用于判断 away 状态）
   * @param userId 用户 ID
   */
  async updateUserActivity(userId: string | Types.ObjectId): Promise<void> {
    try {
      const key = this.getUserOnlineKey(userId);
      const statusKey = this.getUserStatusKey(userId);

      // 检查用户是否在线
      const isOnline = await cacheService.exists(key);
      if (!isOnline) {
        return;
      }

      // 更新状态为 online（从 away 恢复）
      await cacheService.set(statusKey, UserStatus.ONLINE, CacheTTL.USER_STATUS);

      // 刷新 TTL
      await cacheService.expire(key, CacheTTL.USER_ONLINE);

      logger.debug('User activity updated', { userId: userId.toString() });
    } catch (error) {
      logger.error('Failed to update user activity', error, { userId: userId.toString() });
      // 不抛出错误，避免影响主业务流程
    }
  }

  /**
   * 设置用户为离开状态
   * @param userId 用户 ID
   */
  async setUserAway(userId: string | Types.ObjectId): Promise<void> {
    try {
      const statusKey = this.getUserStatusKey(userId);
      await cacheService.set(statusKey, UserStatus.AWAY, CacheTTL.USER_STATUS);
      logger.debug('User set to away', { userId: userId.toString() });
    } catch (error) {
      logger.error('Failed to set user away', error, { userId: userId.toString() });
      throw error;
    }
  }

  /**
   * 检查用户是否在线
   * @param userId 用户 ID
   * @returns 是否在线
   */
  async isUserOnline(userId: string | Types.ObjectId): Promise<boolean> {
    try {
      const key = this.getUserOnlineKey(userId);
      const exists = await cacheService.exists(key);

      if (!exists) {
        return false;
      }

      // 检查是否有活跃的 socket 连接
      const socketIds = await cacheService.smembers(key);
      return socketIds.length > 0;
    } catch (error) {
      logger.error('Failed to check user online status', error, { userId: userId.toString() });
      return false;
    }
  }

  /**
   * 获取用户状态（online/away/offline）
   * @param userId 用户 ID
   * @returns 用户状态
   */
  async getUserStatus(userId: string | Types.ObjectId): Promise<UserStatus> {
    try {
      const statusKey = this.getUserStatusKey(userId);
      const status = await cacheService.get(statusKey);

      if (!status) {
        // 缓存中没有，检查是否真的在线
        const isOnline = await this.isUserOnline(userId);
        return isOnline ? UserStatus.ONLINE : UserStatus.OFFLINE;
      }

      return status as UserStatus;
    } catch (error) {
      logger.error('Failed to get user status', error, { userId: userId.toString() });
      return UserStatus.OFFLINE;
    }
  }

  /**
   * 获取用户在线状态详情
   * @param userId 用户 ID
   * @returns 在线状态详情
   */
  async getUserOnlineStatus(userId: string | Types.ObjectId): Promise<IOnlineStatus> {
    try {
      const key = this.getUserOnlineKey(userId);
      const socketIds = await cacheService.smembers(key);
      const status = await this.getUserStatus(userId);

      return {
        userId: userId.toString(),
        status,
        lastActiveAt: new Date(), // TODO: 可以考虑单独存储最后活跃时间
        socketIds,
        deviceCount: socketIds.length,
      };
    } catch (error) {
      logger.error('Failed to get user online status', error, { userId: userId.toString() });
      return {
        userId: userId.toString(),
        status: UserStatus.OFFLINE,
        lastActiveAt: new Date(),
        socketIds: [],
        deviceCount: 0,
      };
    }
  }

  /**
   * 获取用户的所有 socket 连接 ID
   * @param userId 用户 ID
   * @returns socket ID 列表
   */
  async getUserSocketIds(userId: string | Types.ObjectId): Promise<string[]> {
    try {
      const key = this.getUserOnlineKey(userId);
      return await cacheService.smembers(key);
    } catch (error) {
      logger.error('Failed to get user socket IDs', error, { userId: userId.toString() });
      return [];
    }
  }

  /**
   * 批量检查用户在线状态
   * @param userIds 用户 ID 列表
   * @returns 用户在线状态 Map
   */
  async batchGetUserStatus(userIds: (string | Types.ObjectId)[]): Promise<Map<string, UserStatus>> {
    const statusMap = new Map<string, UserStatus>();

    try {
      // 并发查询所有用户状态
      await Promise.all(
        userIds.map(async (userId) => {
          const status = await this.getUserStatus(userId);
          statusMap.set(userId.toString(), status);
        })
      );

      logger.debug('Batch user status retrieved', { count: userIds.length });
    } catch (error) {
      logger.error('Failed to batch get user status', error, { count: userIds.length });
    }

    return statusMap;
  }

  /**
   * 批量检查用户是否在线
   * @param userIds 用户 ID 列表
   * @returns 用户在线状态 Map
   */
  async batchIsUserOnline(userIds: (string | Types.ObjectId)[]): Promise<Map<string, boolean>> {
    const onlineMap = new Map<string, boolean>();

    try {
      // 并发查询所有用户在线状态
      await Promise.all(
        userIds.map(async (userId) => {
          const isOnline = await this.isUserOnline(userId);
          onlineMap.set(userId.toString(), isOnline);
        })
      );

      logger.debug('Batch user online status checked', { count: userIds.length });
    } catch (error) {
      logger.error('Failed to batch check user online', error, { count: userIds.length });
    }

    return onlineMap;
  }

  /**
   * 清理用户的所有在线状态（强制下线）
   * @param userId 用户 ID
   */
  async clearUserOnlineStatus(userId: string | Types.ObjectId): Promise<void> {
    try {
      const key = this.getUserOnlineKey(userId);
      const statusKey = this.getUserStatusKey(userId);

      await Promise.all([
        cacheService.del(key),
        cacheService.set(statusKey, UserStatus.OFFLINE, CacheTTL.USER_STATUS),
      ]);

      logger.debug('User online status cleared', { userId: userId.toString() });
    } catch (error) {
      logger.error('Failed to clear user online status', error, { userId: userId.toString() });
      throw error;
    }
  }
}

// 导出单例
export const onlineStatusService = new OnlineStatusService();
export default onlineStatusService;
